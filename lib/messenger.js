import { config } from './config.js';
import { log } from './log.js';

const MAX_TEXT = 1900; // Messenger limit is 2000 characters per message

function splitText(text) {
  if (text.length <= MAX_TEXT) return [text];
  const chunks = [];
  let rest = text;
  while (rest.length > MAX_TEXT) {
    let cut = rest.lastIndexOf('\n', MAX_TEXT);
    if (cut < MAX_TEXT * 0.6) cut = rest.lastIndexOf(' ', MAX_TEXT);
    if (cut < MAX_TEXT * 0.6) cut = MAX_TEXT;
    chunks.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);
  return chunks.filter(Boolean);
}

function messagesUrl() {
  const page = config.pageId || 'me';
  const token = encodeURIComponent(config.pageAccessToken);
  return `${config.graphBaseUrl}/${config.graphVersion}/${page}/messages?access_token=${token}`;
}

async function postMessage(psid, text) {
  const res = await fetch(messagesUrl(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      recipient: { id: psid },
      messaging_type: 'RESPONSE',
      message: { text },
    }),
  });

  const raw = await res.text();
  if (!res.ok) {
    const error = new Error(`Send API HTTP ${res.status}: ${raw.slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }
  return raw;
}

export async function sendText(psid, text) {
  if (!config.pageAccessToken) {
    log.error('PAGE_ACCESS_TOKEN is missing; cannot send a reply');
    return { sent: false, reason: 'no_token' };
  }

  const chunks = splitText(text);
  let sent = 0;

  for (const chunk of chunks) {
    let lastError;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await postMessage(psid, chunk);
        lastError = undefined;
        sent += 1;
        break;
      } catch (err) {
        lastError = err;
        log.warn('send attempt failed', { attempt, status: err.status || null, error: err.message });
        if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
    if (lastError) {
      log.error('could not send reply', { psid, error: lastError.message });
      return { sent: sent > 0, reason: 'send_failed' };
    }
  }

  return { sent: true, chunks: sent };
}
