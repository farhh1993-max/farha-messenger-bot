import { config } from './config.js';
import { log } from './log.js';
import { generateJson } from './ai.js';
import { EXTRACTION_PROMPT } from './prompt.js';

// Optional step: when ORDER_WEBHOOK_URL is set, a finished order is posted
// there (WhatsApp bridge, Google Sheet, n8n, anything that accepts JSON).
// Nothing leaves the server unless the owner sets that variable.

export async function extractOrder(history) {
  const messages = [
    { role: 'system', content: EXTRACTION_PROMPT },
    ...history,
    { role: 'user', content: 'استخرج بيانات الطلب من المحادثة اللي فوق ورجّع JSON بس.' },
  ];

  const data = await generateJson(messages, { maxTokens: 250 });
  if (!data) return null;

  const order = {
    product: textOrNull(data.product),
    customer_name: textOrNull(data.customer_name),
    address: textOrNull(data.address),
    phone: textOrNull(data.phone),
    ready: data.ready === true,
  };

  const complete = Boolean(order.product && order.customer_name && order.address && order.phone);
  if (!order.ready || !complete) return null;
  return order;
}

function textOrNull(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export async function forwardOrder(order, psid) {
  if (!config.orderWebhookUrl) return { forwarded: false, reason: 'not_configured' };

  const payload = {
    store: 'فرحة',
    source: 'messenger',
    psid,
    product: order.product,
    customer_name: order.customer_name,
    address: order.address,
    phone: order.phone,
    received_at: new Date().toISOString(),
  };

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.orderWebhookTimeoutMs);
    try {
      const res = await fetch(config.orderWebhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      log.info('order forwarded', { psid });
      return { forwarded: true };
    } catch (err) {
      log.warn('order forwarding failed', { attempt, error: err.message });
      if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 800));
    } finally {
      clearTimeout(timer);
    }
  }

  return { forwarded: false, reason: 'failed' };
}
