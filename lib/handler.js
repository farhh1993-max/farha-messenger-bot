import { config } from './config.js';
import { log } from './log.js';
import {
 alreadySeen,
 getConversation,
 addMessage,
 markOrderForwarded,
 markPending,
 setCustomerName,
} from './state.js';
import { generateReply } from './ai.js';
import { sendText } from './messenger.js';
import { extractOrder, forwardOrder } from './order.js';
import { HANDOFF_REPLY } from './prompt.js';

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

 // Brand-new customer: answer instantly with the fixed first message (no AI
 // call in the way), then queue the chat for the owner and tell them.
 if (conversation.messages.length === 1) {
 const ack = await sendText(senderId, config.firstReplyText);
 if (!ack.sent) {
 log.error('instant first reply not delivered', { psid: senderId, reason: ack.reason });
 } else {
 addMessage(conversation, 'assistant', config.firstReplyText);
 }
 markPending(senderId, conversation, 'new_customer');
 log.info('new chat acknowledged and queued for a human', { psid: senderId });
 await notifyOwner(senderId, text);
 return;
 }

 // A human owns this chat now: keep the transcript, stay quiet, but the owner
 // still hears about every new message.
 if (conversation.pending) {
 log.info('message recorded while a human is answering', { psid: senderId });
 await notifyOwner(senderId, text);
 return;
 }

 const reply = await generateReply(conversation.messages);

 if (reply.handoff) {
 const handoffSend = await sendText(senderId, HANDOFF_REPLY);
 if (!handoffSend.sent) {
 log.error('handoff notice not delivered', { psid: senderId, reason: handoffSend.reason });
 }
 addMessage(conversation, 'assistant', HANDOFF_REPLY);
 markPending(senderId, conversation, 'ai_handoff');
 log.info('chat handed off to a human', { psid: senderId });
 await rememberCustomer(conversation);
 return;
 }

 const sendResult = await sendText(senderId, reply.text);
 if (!sendResult.sent) {
 log.error('reply not delivered', { psid: senderId, reason: sendResult.reason });
 return;
 }

 addMessage(conversation, 'assistant', reply.text);
 log.info('replied', { psid: senderId, source: reply.source, chars: reply.text.length });

 // The AI could not answer (down, or a blocked reply): the customer got the
 // holding message, so a human has to take over as well.
 if (reply.source === 'fallback' || reply.source === 'guard') {
 markPending(senderId, conversation, reply.source === 'guard' ? 'blocked_reply' : 'ai_unavailable');
 log.info('chat queued for a human', { psid: senderId, reason: reply.source });
 await rememberCustomer(conversation);
 return;
 }

 if (config.orderWebhookUrl && !conversation.orderForwarded) {
 const order = await extractOrder(conversation.messages);
 if (order) {
 conversation.order = order;
 setCustomerName(conversation, order.customer_name);
 const result = await forwardOrder(order, senderId);
 if (result.forwarded) markOrderForwarded(conversation);
 }
 }
}

// Tell the owner a customer is waiting. Nothing leaves the server unless
// NOTIFY_WEBHOOK_URL is set; the /pending queue is the fallback.
async function notifyOwner(psid, text) {
 if (!config.notifyWebhookUrl) return;
 const controller = new AbortController();
 const timer = setTimeout(() => controller.abort(), config.notifyWebhookTimeoutMs);
 try {
 const res = await fetch(config.notifyWebhookUrl, {
 method: 'POST',
 headers: { 'Content-Type': 'application/json' },
 body: JSON.stringify({
 store: 'فرحة',
 source: 'messenger',
 psid,
 text,
 received_at: new Date().toISOString(),
 }),
 signal: controller.signal,
 });
 if (!res.ok) throw new Error(`HTTP ${res.status}`);
 log.info('owner notified', { psid });
 } catch (err) {
 log.warn('owner notification failed', { psid, error: err.message });
 } finally {
 clearTimeout(timer);
 }
}

// One extra AI call, only when a chat is handed over, so the human sees a name
// and the collected order details next to the transcript.
async function rememberCustomer(conversation) {
 if (conversation.order) return;
 try {
 const order = await extractOrder(conversation.messages);
 if (!order) return;
 conversation.order = order;
 setCustomerName(conversation, order.customer_name);
 } catch (err) {
 log.warn('could not read the order details for the handoff', { error: err.message });
 }
}
