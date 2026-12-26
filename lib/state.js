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
  const fresh = { messages: [], updatedAt: now, orderForwarded: false };
  conversations.set(senderId, fresh);
  if (conversations.size > CONVERSATIONS_MAX) {
    const oldest = conversations.keys().next();
    if (!oldest.done) conversations.delete(oldest.value);
  }
  return fresh;
}

export function addMessage(conversation, role, content) {
  conversation.messages.push({ role, content });
  if (conversation.messages.length > config.historyLimit) {
    conversation.messages = conversation.messages.slice(-config.historyLimit);
  }
  conversation.updatedAt = Date.now();
}

export function markOrderForwarded(conversation) {
  conversation.orderForwarded = true;
  conversation.updatedAt = Date.now();
}

export function resetState() {
  seenMessageIds.clear();
  conversations.clear();
}
