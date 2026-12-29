const env = process.env;

function pick(...values) {
 for (const value of values) {
 if (typeof value === 'string' && value.trim() !== '') return value.trim();
 }
 return '';
}

function trimSlash(url) {
 return url.replace(/\/+$/, '');
}

function parseModels(raw) {
 return String(raw || '')
 .split(',')
 .map((model) => model.trim())
 .filter(Boolean);
}

// ---- AI provider -----------------------------------------------------------
// Order of preference:
// 1. AI_BASE_URL + AI_API_KEY (any OpenAI-compatible endpoint: Gemini, Groq, ...)
// 2. OPENROUTER_API_KEY (OpenRouter free models)
// If neither is set, the bot still runs and answers with the fixed fallback.
const openrouterKey = pick(env.OPENROUTER_API_KEY);
const genericBaseUrl = pick(env.AI_BASE_URL);
const genericKey = pick(env.AI_API_KEY);

let aiBaseUrl = '';
let aiApiKey = '';
let defaultModels = [];

if (genericBaseUrl && genericKey) {
 aiBaseUrl = trimSlash(genericBaseUrl);
 aiApiKey = genericKey;
 defaultModels = ['gemini-2.0-flash'];
} else if (openrouterKey) {
 aiBaseUrl = trimSlash(pick(env.OPENROUTER_BASE_URL, 'https://openrouter.ai/api/v1'));
 aiApiKey = openrouterKey;
 defaultModels = ['openrouter/free', 'google/gemma-4-31b-it:free', 'z-ai/glm-5.3:free'];
}

const aiModels = parseModels(env.AI_MODEL);
if (aiModels.length === 0) aiModels.push(...defaultModels);

export const config = {
 port: Number(pick(env.PORT, '3000')),

 // Meta / Messenger
 pageAccessToken: pick(env.PAGE_ACCESS_TOKEN),
 verifyToken: pick(env.VERIFY_TOKEN),
 pageId: pick(env.PAGE_ID),
 appSecret: pick(env.APP_SECRET),

 // Guards the owner's endpoints (GET /pending, POST /reply).
 adminKey: pick(env.ADMIN_KEY),
 graphBaseUrl: trimSlash(pick(env.GRAPH_BASE_URL, 'https://graph.facebook.com')),
 graphVersion: pick(env.GRAPH_VERSION, 'v23.0'),

 // AI
 aiBaseUrl,
 aiApiKey,
 aiModels,
 aiTimeoutMs: Number(pick(env.AI_TIMEOUT_MS, '20000')),
 aiReferer: pick(env.AI_REFERER, 'https://github.com/farhh1993-max/farha-messenger-bot'),
 aiTitle: pick(env.AI_TITLE, 'Farha Messenger Bot'),

 // Optional: forward a completed order to a URL the owner controls
 orderWebhookUrl: pick(env.ORDER_WEBHOOK_URL),
 orderWebhookTimeoutMs: Number(pick(env.ORDER_WEBHOOK_TIMEOUT_MS, '8000')),

 // Owner notifications: POST JSON to this URL on every new customer message
 notifyWebhookUrl: pick(env.NOTIFY_WEBHOOK_URL),
 notifyWebhookTimeoutMs: Number(pick(env.NOTIFY_WEBHOOK_TIMEOUT_MS, '5000')),

 // What a brand-new customer gets instantly, before any AI call. Overridable
 // from the Render env (FIRST_REPLY_TEXT) so the wording and the numbers can
 // change without a deploy.
 firstReplyText: pick(
 env.FIRST_REPLY_TEXT,
 'أهلًا بيكي في فرحه 🌸 وصلتنا رسالتك. السعر ٨٩٩ جنيه والشحن ٦٠ لأي محافظة. تحبي أحجزلك واحدة باسمك؟',
 ),

 // Conversation memory
 historyLimit: Number(pick(env.HISTORY_LIMIT, '12')),
 conversationTtlMs: Number(pick(env.CONVERSATION_TTL_MINUTES, '360')) * 60 * 1000,
};

export const aiReady = Boolean(config.aiBaseUrl && config.aiApiKey && config.aiModels.length > 0);

export function describeConfig() {
 return {
 port: config.port,
 pageAccessToken: config.pageAccessToken ? 'set' : 'MISSING',
 verifyToken: config.verifyToken ? 'set' : 'MISSING',
 pageId: config.pageId || 'MISSING (falling back to /me)',
 appSecret: config.appSecret ? 'set (signature check on)' : 'not set (signature check off)',
 admin: config.adminKey ? 'set' : 'MISSING',
 ai: aiReady ? `${config.aiBaseUrl} | ${config.aiModels.join(', ')}` : 'disabled (fixed fallback reply)',
 orderWebhook: config.orderWebhookUrl ? 'set' : 'not set',
 notifyWebhook: config.notifyWebhookUrl ? 'set' : 'not set',
 };
}
