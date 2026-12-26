import { config } from './config.js';

// Meta re-delivers events when it does not get a fast 200, and the same
// message can arrive twice. We remember message ids for a while so a customer
// never gets the same answer twice.
const seenMessageIds = new Map();
const SEEN_TTL_MS = 30 * 60 * 1000;
const SEEN_MAX = 5000;

// One short conversation per customer, kept in memory only.
const conversations = new Map();
const CONVERSATIONS_MAX = 500;

export function alreadySeen(messageId) {
  if (!messageId) return false;
  const now = Date.now();
  const seenAt = seenMessageIds.get(messageId);
  if (seenAt && now - seenAt < SEEN_TTL_MS) return true;
  seenMessageIds.set(messageId, now);
  sweepSeen(now);
  return false;
}

function sweepSeen(now) {
  if (seenMessageIds.size <= SEEN_MAX) return;
  for (const [id, seenAt] of seenMessageIds) {
    if (now - seenAt > SEEN_TTL_MS) seenMessageIds.delete(id);
  }
  // Still too big: drop the oldest entries (Map keeps insertion order).
  while (seenMessageIds.size > SEEN_MAX) {
    const oldest = seenMessageIds.keys().next();
    if (oldest.done) break;
    seenMessageIds.delete(oldest.value);
  }
}

export function getConversation(senderId) {
  const now = Date.now();
  const existing = conversations.get(senderId);
  if (existing && now - existing.updatedAt < config.conversationTtlMs) {
    existing.updatedAt = now;
    return existing;
  }
  const fresh = {
    messages: [],
    updatedAt: now,
    orderForwarded: false,
    pending: false,
    pendingSince: null,
    pendingReason: null,
    customerName: null,
    order: null,
  };
  conversations.set(senderId, fresh);
  if (conversations.size > CONVERSATIONS_MAX) {
    const oldest = conversations.keys().next();
    if (!oldest.done) conversations.delete(oldest.value);
  }
  return fresh;
}

export function addMessage(conversation, role, content) {
  conversation.messages.push({ role, content, at: new Date().toISOString() });
  if (conversation.messages.length > config.historyLimit) {
    conversation.messages = conversation.messages.slice(-config.historyLimit);
  }
  conversation.updatedAt = Date.now();
}

export function markOrderForwarded(conversation) {
  conversation.orderForwarded = true;
  conversation.updatedAt = Date.now();
}

export function setCustomerName(conversation, name) {
  if (typeof name === 'string' && name.trim() !== '') conversation.customerName = name.trim();
}

// ---- handoff: conversations a human has to answer -------------------------
// A conversation goes pending when the AI says it is out of its depth (or when
// the AI itself is down). While pending, incoming messages are still recorded
// so the human sees the whole thread, but the bot stays quiet so the customer
// does not get two different answers.

export function markPending(senderId, conversation, reason) {
  conversation.pending = true;
  conversation.pendingSince = new Date().toISOString();
  conversation.pendingReason = reason || 'handoff';
  conversation.updatedAt = Date.now();
  return conversation;
}

export function clearPending(senderId) {
  const conversation = conversations.get(senderId);
  if (!conversation) return false;
  conversation.pending = false;
  conversation.pendingSince = null;
  conversation.pendingReason = null;
  conversation.updatedAt = Date.now();
  return true;
}

export function isPending(senderId) {
  const conversation = conversations.get(senderId);
  return Boolean(conversation && conversation.pending);
}

export function listPending({ messagesLimit = 10 } = {}) {
  const items = [];
  for (const [psid, conversation] of conversations) {
    if (!conversation.pending) continue;
    const messages = conversation.messages.slice(-messagesLimit).map((message) => ({
      role: message.role,
      text: message.content,
      at: message.at || null,
    }));
    const last = conversation.messages[conversation.messages.length - 1];
    items.push({
      psid,
      name: conversation.customerName || null,
      pending_since: conversation.pendingSince,
      reason: conversation.pendingReason,
      order: conversation.order || null,
      last_message_at: last ? last.at || null : null,
      messages,
    });
  }
  items.sort((a, b) => String(b.last_message_at || '').localeCompare(String(a.last_message_at || '')));
  return items;
}

export function resetState() {
  seenMessageIds.clear();
  conversations.clear();
}
