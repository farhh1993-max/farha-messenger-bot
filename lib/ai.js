import { config, aiReady } from './config.js';
import { log } from './log.js';
import { SYSTEM_PROMPT, FALLBACK_REPLY, HANDOFF_MARKER } from './prompt.js';

// Words the bot must never use about a product (owner's rule).
const FORBIDDEN = [/أصلي/, /اصلي/, /أوريجينال/, /اوريجينال/, /أورجنال/, /ضمان/, /ضمانة/];

async function callChat(model, messages, { temperature = 0.4, maxTokens = 300, json = false } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.aiTimeoutMs);
  try {
    const body = {
      model,
      messages,
      temperature,
      max_tokens: maxTokens,
    };
    if (json) body.response_format = { type: 'json_object' };

    const res = await fetch(`${config.aiBaseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.aiApiKey}`,
        'HTTP-Referer': config.aiReferer,
        'X-Title': config.aiTitle,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    const raw = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${raw.slice(0, 200)}`);

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error('response was not JSON');
    }
    const text = data?.choices?.[0]?.message?.content;
    if (typeof text !== 'string' || text.trim() === '') throw new Error('empty reply');
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

async function callWithFallbackModels(messages, options) {
  for (const model of config.aiModels) {
    try {
      const text = await callChat(model, messages, options);
      return { text, model };
    } catch (err) {
      log.warn('AI model failed, trying next', { model, error: err.message });
    }
  }
  return null;
}

function cleanReply(text) {
  return text
    .replace(/^```[a-z]*\n?/i, '')
    .replace(/```$/, '')
    .replace(/^["'«»]+|["'«»]+$/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, 3000);
}

export async function generateReply(history) {
  if (!aiReady) {
    log.warn('AI is not configured; sending the fixed fallback reply');
    return { text: FALLBACK_REPLY, source: 'fallback' };
  }

  const messages = [{ role: 'system', content: SYSTEM_PROMPT }, ...history];
  const result = await callWithFallbackModels(messages, {});
  if (!result) return { text: FALLBACK_REPLY, source: 'fallback' };

  const reply = cleanReply(result.text);
  if (reply === '') return { text: FALLBACK_REPLY, source: 'fallback' };

  // The model asked for a human: no invented answer, just the handoff.
  if (new RegExp(`(^|[^A-Za-z])${HANDOFF_MARKER}([^A-Za-z]|$)`, 'i').test(reply)) {
    log.info('the AI asked for a human', { model: result.model });
    return { handoff: true, text: '', source: 'handoff' };
  }

  const forbidden = FORBIDDEN.find((pattern) => pattern.test(reply));
  if (forbidden) {
    // The owner's rule: never claim a product is "أصلي" or has a "ضمان".
    log.warn('reply blocked by the forbidden-words guard', { model: result.model, word: String(forbidden) });
    return { text: FALLBACK_REPLY, source: 'guard' };
  }

  return { text: reply, source: result.model };
}

export async function generateJson(messages, { maxTokens = 300 } = {}) {
  if (!aiReady) return null;
  const result = await callWithFallbackModels(messages, { temperature: 0, maxTokens, json: true });
  if (!result) return null;

  const text = result.text.replace(/^```(?:json)?\n?/i, '').replace(/```$/, '').trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    log.warn('could not parse AI JSON', { preview: text.slice(0, 120) });
    return null;
  }
}
