// Local end-to-end test. Runs the real server against fake Meta Graph API,
// fake AI endpoint and fake order endpoint. No network, no real keys.
//   node test/local-test.mjs
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const VERIFY_TOKEN = 'test-verify-token';
const APP_SECRET = 'test-app-secret';
const PAGE_ID = '111222333';
const PAGE_TOKEN = 'test-page-token';
const ADMIN_KEY = 'test-admin-key';

let passed = 0;
const failures = [];

function check(name, condition, detail) {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`  FAIL  ${name}${detail ? ` -> ${detail}` : ''}`);
  }
}

function startStub(onRequest) {
  const state = { requests: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let parsed = null;
      try { parsed = body ? JSON.parse(body) : null; } catch { parsed = body; }
      state.requests.push({ method: req.method, url: req.url, body: parsed });
      const reply = onRequest(parsed, req, state) || {};
      const status = reply.status || 200;
      const payload = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body || {});
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(payload);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, state, port: server.address().port }));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(predicate, timeoutMs = 5000, label = 'condition') {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await sleep(50);
  }
  throw new Error(`timeout waiting for ${label}`);
}

// ---------------------------------------------------------------- fake AI
const ai = { reply: 'أهلا بيك في فرحة، تحب تعرف عن أنهي منتج؟', fail: false, orderJson: null };
const aiStub = await startStub((body) => {
  if (ai.fail) return { status: 500, body: { error: 'model down' } };
  const system = body?.messages?.[0]?.content || '';
  if (system.includes('بتستخرج')) {
    return { body: { choices: [{ message: { content: JSON.stringify(ai.orderJson || {}) } }] } };
  }
  return { body: { choices: [{ message: { content: ai.reply } }] } };
});

// ------------------------------------------------------------ fake Graph API
const graphStub = await startStub((body) => {
  // The real Send API answers 400 when the text is not inside message.text.
  if (!body || typeof body.message?.text !== 'string') {
    return { status: 400, body: { error: { message: '(#100) must send a message or state', code: 100 } } };
  }
  return { body: { recipient_id: 'x', message_id: `mid.sent.${Date.now()}` } };
});

// ---------------------------------------------------------- fake order sink
const orderStub = await startStub(() => ({ body: { ok: true } }));

// ----------------------------------------------------------------- app
const appPort = await (async () => {
  const probe = http.createServer();
  await new Promise((r) => probe.listen(0, '127.0.0.1', r));
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  return port;
})();

const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(appPort),
    PAGE_ACCESS_TOKEN: PAGE_TOKEN,
    VERIFY_TOKEN,
    PAGE_ID,
    APP_SECRET,
    ADMIN_KEY,
    OPENROUTER_API_KEY: 'test-ai-key',
    OPENROUTER_BASE_URL: `http://127.0.0.1:${aiStub.port}`,
    AI_MODEL: 'test/free-model',
    GRAPH_BASE_URL: `http://127.0.0.1:${graphStub.port}`,
    GRAPH_VERSION: 'v23.0',
    ORDER_WEBHOOK_URL: `http://127.0.0.1:${orderStub.port}/order`,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const appLog = [];
child.stdout.on('data', (d) => appLog.push(String(d)));
child.stderr.on('data', (d) => appLog.push(String(d)));

const base = `http://127.0.0.1:${appPort}`;

async function waitForApp() {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    try {
      const res = await fetch(`${base}/health`);
      if (res.ok) return;
    } catch { /* not up yet */ }
    await sleep(100);
  }
  throw new Error('app did not start');
}

function signedPost(payload, { secret = APP_SECRET, signature } = {}) {
  const body = JSON.stringify(payload);
  const header = signature ?? `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
  return fetch(`${base}/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': header },
    body,
  });
}

function messageEvent({ psid = 'psid-1', mid, text, echo = false, attachments = null }) {
  const message = { mid, ...(echo ? { is_echo: true } : {}) };
  if (text !== undefined) message.text = text;
  if (attachments) message.attachments = attachments;
  return { object: 'page', entry: [{ id: PAGE_ID, time: Date.now(), messaging: [{ sender: { id: psid }, recipient: { id: PAGE_ID }, timestamp: Date.now(), message }] }] };
}

const sent = () => graphStub.state.requests.filter((r) => r.method === 'POST');
const sendsFor = (psid) => sent().filter((r) => r.body?.recipient?.id === psid);

let midCounter = 0;
const nextMid = () => `mid.${Date.now()}.${(midCounter += 1)}`;

async function main() {
  await waitForApp();
  console.log('\n-- health & verification');
  const health = await (await fetch(`${base}/health`)).json();
  check('GET /health answers ok', health.ok === true, JSON.stringify(health));

  const privacy = await fetch(`${base}/privacy`);
  const privacyHtml = await privacy.text();
  check('GET /privacy returns an HTML page', privacy.status === 200 && (privacy.headers.get('content-type') || '').includes('text/html'));
  check('the privacy page is Arabic and RTL', privacyHtml.includes('dir="rtl"') && privacyHtml.includes('lang="ar"') && privacyHtml.includes('سياسة الخصوصية'));
  check('the privacy page mentions the four collected fields', ['الاسم', 'رقم الموبايل', 'العنوان', 'المنتج'].every((word) => privacyHtml.includes(word)));
  check('the privacy page mentions deletion and the AI provider', privacyHtml.includes('حذف') && privacyHtml.includes('الذكاء الاصطناعي'));
  check('the privacy page loads nothing external', !/<(script|link|img)[^>]+(src|href)="https?:/i.test(privacyHtml) && !privacyHtml.includes('<script'));
  check('the privacy page has an update date', privacyHtml.includes('26 ديسمبر 2026'));

  const okVerify = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=challenge-42`);
  check('GET /webhook with the right token returns the challenge', okVerify.status === 200 && (await okVerify.text()) === 'challenge-42');

  const badToken = await fetch(`${base}/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=x`);
  check('GET /webhook with a wrong token is refused', badToken.status === 403);

  const badMode = await fetch(`${base}/webhook?hub.mode=unsubscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=x`);
  check('GET /webhook without subscribe mode is refused', badMode.status === 400);

  console.log('\n-- signature check');
  const badSig = await signedPost(messageEvent({ mid: nextMid(), text: 'هاي' }), { signature: 'sha256=deadbeef' });
  check('POST /webhook with a bad signature is refused', badSig.status === 403);
  check('a refused request sends nothing', sent().length === 0, `sends=${sent().length}`);

  console.log('\n-- a normal text message');
  const firstMid = nextMid();
  const okPost = await signedPost(messageEvent({ psid: 'psid-A', mid: firstMid, text: 'عندكم تلاجة؟' }));
  check('POST /webhook is accepted', okPost.status === 200);
  await waitFor(() => sendsFor('psid-A').length === 1, 5000, 'first reply');
  const firstSend = sendsFor('psid-A')[0];
  check('the customer got exactly one reply', sendsFor('psid-A').length === 1);
  check('the reply is the AI answer', firstSend.body.message.text === ai.reply, firstSend.body.message.text);
  check('the reply goes to the right customer', firstSend.body.recipient.id === 'psid-A');
  check('the page token is used for the Send API', decodeURIComponent(firstSend.url).includes(`access_token=${PAGE_TOKEN}`));
  check('messaging_type is RESPONSE', firstSend.body.messaging_type === 'RESPONSE');
  check('the AI got the Arabic system prompt', (aiStub.state.requests[0]?.body?.messages?.[0]?.content || '').includes('فرحة'));

  console.log('\n-- duplicates, echoes and non-text');
  await signedPost(messageEvent({ psid: 'psid-A', mid: firstMid, text: 'عندكم تلاجة؟' }));
  await sleep(400);
  check('the same message id is never answered twice', sendsFor('psid-A').length === 1, `sends=${sendsFor('psid-A').length}`);

  await signedPost(messageEvent({ psid: 'psid-A', mid: nextMid(), text: 'أهلا', echo: true }));
  await sleep(300);
  check('the page echo is ignored', sendsFor('psid-A').length === 1);

  await signedPost(messageEvent({ psid: 'psid-B', mid: nextMid(), attachments: [{ type: 'image', payload: { url: 'https://example.com/a.jpg' } }] }));
  await sleep(300);
  check('an image-only message is ignored', sendsFor('psid-B').length === 0);

  await signedPost({ object: 'page', entry: [{ id: PAGE_ID, time: Date.now(), messaging: [{ sender: { id: 'psid-C' }, recipient: { id: PAGE_ID }, delivery: { mids: ['mid.x'], watermark: Date.now() } }] }] });
  await sleep(300);
  check('a delivery receipt is ignored', sendsFor('psid-C').length === 0);

  const selfPost = await signedPost(messageEvent({ psid: PAGE_ID, mid: nextMid(), text: 'رسالة من الصفحة نفسها' }));
  await sleep(300);
  check('a message whose sender is the page itself is ignored', selfPost.status === 200 && sendsFor(PAGE_ID).length === 0);

  console.log('\n-- the AI is down');
  ai.fail = true;
  await signedPost(messageEvent({ psid: 'psid-D', mid: nextMid(), text: 'السعر كام؟' }));
  await waitFor(() => sendsFor('psid-D').length === 1, 5000, 'fallback reply');
  check('the fixed fallback reply is sent when the AI fails', sendsFor('psid-D')[0].body.message.text === 'وصلتنا رسالتك، هنرد عليك في أقرب وقت.', sendsFor('psid-D')[0].body.message.text);
  ai.fail = false;

  console.log('\n-- forbidden words guard');
  ai.reply = 'الجهاز أصلي وعليه ضمان سنة.';
  await signedPost(messageEvent({ psid: 'psid-E', mid: nextMid(), text: 'أصلي؟' }));
  await waitFor(() => sendsFor('psid-E').length === 1, 5000, 'guard reply');
  check('a reply claiming "أصلي" or "ضمان" is replaced by the fallback', sendsFor('psid-E')[0].body.message.text === 'وصلتنا رسالتك، هنرد عليك في أقرب وقت.', sendsFor('psid-E')[0].body.message.text);

  console.log('\n-- conversation memory');
  ai.reply = 'تمام، ابعتلي اسمك والعنوان ورقم الموبايل.';
  await signedPost(messageEvent({ psid: 'psid-F', mid: nextMid(), text: 'عايز بوتاجاز' }));
  await waitFor(() => sendsFor('psid-F').length === 1, 5000, 'first turn for F');
  const aiCallsBefore = aiStub.state.requests.length;
  await signedPost(messageEvent({ psid: 'psid-F', mid: nextMid(), text: 'اسمي إبراهيم' }));
  await waitFor(() => sendsFor('psid-F').length === 2, 5000, 'second turn for F');
  const secondCall = aiStub.state.requests[aiCallsBefore]?.body;
  const roles = (secondCall?.messages || []).map((m) => m.role).join(',');
  check('the previous turns are sent to the AI', roles === 'system,user,assistant,user', roles);
  check('the earlier customer message is in the history', JSON.stringify(secondCall?.messages || []).includes('عايز بوتاجاز'));

  console.log('\n-- long reply splitting');
  ai.reply = 'ك'.repeat(2500);
  await signedPost(messageEvent({ psid: 'psid-G', mid: nextMid(), text: 'كلام طويل' }));
  await waitFor(() => sendsFor('psid-G').length === 2, 5000, 'split reply');
  check('a reply over 2000 characters is split into two messages', sendsFor('psid-G').length === 2);
  check('no chunk exceeds the Messenger limit', sendsFor('psid-G').every((r) => r.body.message.text.length <= 1900));
  ai.reply = 'تمام يا إبراهيم، سجلت طلبك وهنكلمك على 01000000000 لتأكيد التفاصيل.';

  console.log('\n-- order extraction and forwarding');
  ai.orderJson = { product: 'بوتاجاز 5 شعلة', customer_name: 'إبراهيم', address: 'القاهرة، مدينة نصر، شارع 9', phone: '01000000000', ready: true };
  await signedPost(messageEvent({ psid: 'psid-H', mid: nextMid(), text: 'عايز بوتاجاز 5 شعلة، اسمي إبراهيم، القاهرة مدينة نصر شارع 9، 01000000000' }));
  await waitFor(() => orderStub.state.requests.length === 1, 6000, 'order forward');
  const order = orderStub.state.requests[0];
  check('the finished order is posted to ORDER_WEBHOOK_URL', Boolean(order));
  check('the order carries the four fields', order?.body?.product === 'بوتاجاز 5 شعلة' && order?.body?.customer_name === 'إبراهيم' && order?.body?.address?.includes('مدينة نصر') && order?.body?.phone === '01000000000', JSON.stringify(order?.body));
  check('the order carries the customer id and store name', order?.body?.psid === 'psid-H' && order?.body?.store === 'فرحة');

  await signedPost(messageEvent({ psid: 'psid-H', mid: nextMid(), text: 'شكرا' }));
  await waitFor(() => sendsFor('psid-H').length === 2, 5000, 'follow-up message');
  await sleep(600);
  check('the same order is not forwarded twice', orderStub.state.requests.length === 1, `orders=${orderStub.state.requests.length}`);

  console.log('\n-- partial order is not forwarded');
  ai.orderJson = { product: 'تكييف', customer_name: null, address: null, phone: null, ready: false };
  await signedPost(messageEvent({ psid: 'psid-I', mid: nextMid(), text: 'عايز تكييف' }));
  await waitFor(() => sendsFor('psid-I').length === 1, 5000, 'reply for I');
  await sleep(800);
  check('an incomplete order stays inside the chat', orderStub.state.requests.length === 1, `orders=${orderStub.state.requests.length}`);

  console.log('\n-- handoff to a human');
  const adminHeaders = { 'x-admin-key': ADMIN_KEY };
  const pendingNoKey = await fetch(`${base}/pending`);
  check('GET /pending without the admin key is refused', pendingNoKey.status === 401);
  const pendingBadKey = await fetch(`${base}/pending`, { headers: { 'x-admin-key': 'wrong' } });
  check('GET /pending with a wrong admin key is refused', pendingBadKey.status === 401);

  ai.reply = 'HANDOFF';
  await signedPost(messageEvent({ psid: 'psid-J', mid: nextMid(), text: 'عندكم شاشة ٦٥ بوصة سامسونج؟' }));
  await waitFor(() => sendsFor('psid-J').length === 1, 5000, 'handoff notice');
  check('the customer gets the handoff notice instead of an invented answer', sendsFor('psid-J')[0].body.message.text === 'ثانية واحدة أتأكدلك وأرد عليك.', sendsFor('psid-J')[0].body.message.text);

  const pending = await (await fetch(`${base}/pending`, { headers: adminHeaders })).json();
  const entry = (pending.pending || []).find((item) => item.psid === 'psid-J');
  check('the handed-over chat appears in /pending', Boolean(entry), JSON.stringify(pending).slice(0, 300));
  check('the pending entry carries the transcript', (entry?.messages || []).some((m) => m.text.includes('سامسونج')));
  check('the pending entry carries the last message time', Boolean(entry?.last_message_at));

  await signedPost(messageEvent({ psid: 'psid-J', mid: nextMid(), text: 'وكمان عايز أعرف التوصيل' }));
  await sleep(600);
  check('the bot stays quiet while a human owns the chat', sendsFor('psid-J').length === 1, `sends=${sendsFor('psid-J').length}`);
  const pending2 = await (await fetch(`${base}/pending`, { headers: adminHeaders })).json();
  const entry2 = (pending2.pending || []).find((item) => item.psid === 'psid-J');
  check('the new message is recorded for the human', (entry2?.messages || []).some((m) => m.text.includes('التوصيل')));

  const replyNoKey = await fetch(`${base}/reply`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ psid: 'psid-J', text: 'أهلا' }) });
  check('POST /reply without the admin key is refused', replyNoKey.status === 401);
  const replyBadBody = await fetch(`${base}/reply`, { method: 'POST', headers: { ...adminHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ psid: 'psid-J' }) });
  check('POST /reply without text is refused', replyBadBody.status === 400);

  const adminAnswer = 'أهلا بيك، الشاشة متوفرة وهنأكدلك التوصيل بكرة.';
  const replyOk = await fetch(`${base}/reply`, { method: 'POST', headers: { ...adminHeaders, 'Content-Type': 'application/json' }, body: JSON.stringify({ psid: 'psid-J', text: adminAnswer }) });
  const replyBody = await replyOk.json();
  check('POST /reply sends the human answer', replyOk.status === 200 && replyBody.sent === true, JSON.stringify(replyBody));
  await waitFor(() => sendsFor('psid-J').length === 2, 5000, 'admin reply sent');
  check('the answer reaches the customer', sendsFor('psid-J')[1].body.message.text === adminAnswer, sendsFor('psid-J')[1].body.message.text);

  const pending3 = await (await fetch(`${base}/pending`, { headers: adminHeaders })).json();
  check('the chat leaves the queue after the human answer', !(pending3.pending || []).some((item) => item.psid === 'psid-J'), JSON.stringify(pending3).slice(0, 300));

  ai.reply = 'تمام، تحب أبعتلك تفاصيل أكتر؟';
  await signedPost(messageEvent({ psid: 'psid-J', mid: nextMid(), text: 'تمام شكرا' }));
  await waitFor(() => sendsFor('psid-J').length === 3, 5000, 'bot answers again');
  check('the bot answers again once the chat is back', sendsFor('psid-J')[2].body.message.text === ai.reply, sendsFor('psid-J')[2].body.message.text);

  console.log('\n-- the AI being down also queues the chat');
  ai.fail = true;
  await signedPost(messageEvent({ psid: 'psid-K', mid: nextMid(), text: 'في مشكلة في الطلب' }));
  await waitFor(() => sendsFor('psid-K').length === 1, 5000, 'fallback for K');
  ai.fail = false;
  const pendingK = await (await fetch(`${base}/pending`, { headers: adminHeaders })).json();
  check('a chat answered by the fallback reply is queued for a human', (pendingK.pending || []).some((item) => item.psid === 'psid-K'), JSON.stringify(pendingK).slice(0, 300));
}

main()
  .catch((err) => {
    failures.push(`test run crashed: ${err.message}`);
    console.log(`\nCRASH: ${err.message}`);
  })
  .finally(async () => {
    child.kill('SIGKILL');
    for (const stub of [aiStub, graphStub, orderStub]) stub.server.close();
    console.log(`\n=== ${passed} passed, ${failures.length} failed`);
    if (failures.length) {
      console.log('failures:');
      for (const f of failures) console.log(` - ${f}`);
      console.log('\n--- server log ---');
      console.log(appLog.join('').slice(-4000));
      process.exit(1);
    }
    process.exit(0);
  });
