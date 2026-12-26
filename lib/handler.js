import { config } from './config.js';
import { log } from './log.js';
import { alreadySeen, getConversation, addMessage, markOrderForwarded } from './state.js';
import { generateReply } from './ai.js';
import { sendText } from './messenger.js';
import { extractOrder, forwardOrder } from './order.js';

export function handleWebhookPayload(payload) {
  if (!payload || payload.object !== 'page') {
    log.warn('ignored payload: not a page event', { object: payload?.object ?? null });
    return;
  }

  const entries = Array.isArray(payload.entry) ? payload.entry : [];
  for (const entry of entries) {
    const events = Array.isArray(entry?.messaging) ? entry.messaging : [];
    for (const event of events) {
      handleMessagingEvent(event, entry.id).catch((err) => {
        log.error('event handling failed', { error: err.message });
      });
    }
  }
}

export async function handleMessagingEvent(event, entryPageId) {
  const message = event?.message;
  if (!message) return; // delivery / read / postback / reaction events

  // Echoes: the page's own outgoing messages come back with is_echo = true.
  if (message.is_echo === true) return;
  if (message.is_deleted === true) return;

  const senderId = String(event?.sender?.id ?? '');
  if (!senderId) return;

  const pageIds = [entryPageId, config.pageId].filter(Boolean).map(String);
  if (pageIds.includes(senderId)) return; // never answer the page itself

  // Text only: stickers, photos, audio and files are ignored.
  const text = typeof message.text === 'string' ? message.text.trim() : '';
  if (text === '') {
    log.info('ignored non-text message', { psid: senderId, hasAttachments: Boolean(message.attachments) });
    return;
  }

  // Same message delivered twice: answer only once.
  if (alreadySeen(message.mid)) {
    log.info('ignored duplicate message', { mid: message.mid });
    return;
  }

  const conversation = getConversation(senderId);
  addMessage(conversation, 'user', text);

  const reply = await generateReply(conversation.messages);
  const sendResult = await sendText(senderId, reply.text);
  if (!sendResult.sent) {
    log.error('reply not delivered', { psid: senderId, reason: sendResult.reason });
    return;
  }

  addMessage(conversation, 'assistant', reply.text);
  log.info('replied', { psid: senderId, source: reply.source, chars: reply.text.length });

  if (config.orderWebhookUrl && !conversation.orderForwarded) {
    const order = await extractOrder(conversation.messages);
    if (order) {
      const result = await forwardOrder(order, senderId);
      if (result.forwarded) markOrderForwarded(conversation);
    }
  }
}
