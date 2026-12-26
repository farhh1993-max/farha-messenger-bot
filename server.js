import http from 'node:http';
import crypto from 'node:crypto';
import { config, describeConfig, aiReady } from './lib/config.js';
import { log } from './lib/log.js';
import { handleWebhookPayload } from './lib/handler.js';
import { PRIVACY_HTML } from './lib/privacy.js';

const MAX_BODY_BYTES = 1_000_000;

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''), 'utf8');
  const right = Buffer.from(String(b ?? ''), 'utf8');
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

// GET /webhook : Meta's one-time verification handshake
function handleVerify(url, res) {
  const mode = url.searchParams.get('hub.mode');
  const token = url.searchParams.get('hub.verify_token');
  const challenge = url.searchParams.get('hub.challenge') ?? '';

  if (!config.verifyToken) {
    log.error('VERIFY_TOKEN is not set, verification cannot succeed');
    return sendJson(res, 500, { error: 'verify_token_not_configured' });
  }
  if (mode !== 'subscribe') {
    log.warn('verification failed: hub.mode is not subscribe', { mode });
    return sendJson(res, 400, { error: 'bad_mode' });
  }
  if (!safeEqual(token, config.verifyToken)) {
    log.warn('verification failed: verify token mismatch');
    return sendJson(res, 403, { error: 'bad_verify_token' });
  }

  log.info('webhook verified by Meta');
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(challenge);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body_too_large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function signatureIsValid(rawBody, header) {
  if (!config.appSecret) return true;
  const received = String(header || '');
  if (!received.startsWith('sha256=')) return false;
  const expected = crypto.createHmac('sha256', config.appSecret).update(rawBody).digest('hex');
  return safeEqual(received.slice('sha256='.length), expected);
}

// POST /webhook : incoming Messenger events
async function handleIncoming(req, res) {
  let rawBody;
  try {
    rawBody = await readBody(req);
  } catch (err) {
    log.warn('could not read request body', { error: err.message });
    return sendJson(res, 413, { error: 'body_too_large' });
  }

  if (!signatureIsValid(rawBody, req.headers['x-hub-signature-256'])) {
    log.warn('rejected request: bad X-Hub-Signature-256');
    return sendJson(res, 403, { error: 'bad_signature' });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    log.warn('rejected request: body is not JSON');
    return sendJson(res, 400, { error: 'bad_json' });
  }

  // Answer Meta immediately (it retries when the answer is slow) and do the
  // AI work afterwards.
  sendJson(res, 200, { received: true });
  try {
    handleWebhookPayload(payload);
  } catch (err) {
    log.error('webhook dispatch failed', { error: err.message });
  }
}

// GET /privacy : Arabic privacy policy page (link for the Meta app settings)
function handlePrivacy(res) {
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(PRIVACY_HTML),
    'Cache-Control': 'public, max-age=3600',
  });
  res.end(PRIVACY_HTML);
}

function handleHealth(res) {
  sendJson(res, 200, {
    ok: true,
    service: 'farha-messenger-bot',
    ai: aiReady ? 'ready' : 'fallback-only',
    page: config.pageId || null,
    verify_token: config.verifyToken ? 'set' : 'missing',
    page_access_token: config.pageAccessToken ? 'set' : 'missing',
    signature_check: config.appSecret ? 'on' : 'off',
    uptime_seconds: Math.round(process.uptime()),
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
    return handleHealth(res);
  }
  if (req.method === 'GET' && url.pathname === '/privacy') {
    return handlePrivacy(res);
  }
  if (req.method === 'GET' && url.pathname === '/webhook') {
    return handleVerify(url, res);
  }
  if (req.method === 'POST' && url.pathname === '/webhook') {
    return handleIncoming(req, res);
  }
  if (req.method === 'GET' && url.pathname === '/favicon.ico') {
    res.writeHead(204);
    return res.end();
  }
  return sendJson(res, 404, { error: 'not_found' });
});

server.listen(config.port, () => {
  log.info('farha-messenger-bot listening', { port: config.port, config: describeConfig() });
  if (!config.pageAccessToken) log.error('PAGE_ACCESS_TOKEN is missing: replies cannot be sent');
  if (!config.verifyToken) log.error('VERIFY_TOKEN is missing: Meta verification will fail');
  if (!config.appSecret) log.warn('APP_SECRET is not set: incoming requests are not signature-checked');
});

process.on('unhandledRejection', (reason) => {
  log.error('unhandled rejection', { error: String(reason) });
});

process.on('SIGTERM', () => {
  log.info('SIGTERM received, shutting down');
  server.close(() => process.exit(0));
});
