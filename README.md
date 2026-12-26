# بوت ماسنجر متجر «فرحة»

سيرفر صغير (Node.js، من غير أي مكتبات خارجية) بيستقبل رسايل صفحة **فرحة** على ماسنجر، ويرد على الرسايل النصية كخدمة عملاء بالعربي المصري، ويجمع بيانات الطلب: اسم المنتج، الاسم، العنوان، رقم الموبايل.

- متحطش أي مفتاح في الكود. كل الإعدادات من Environment variables على Render.
- بيشتغل على خطة Render المجانية.
- لما الـAI يفشل، بيرد رد ثابت: «وصلتنا رسالتك، هنرد عليك في أقرب وقت.»

## الملفات

| الملف | وظيفته |
| --- | --- |
| `server.js` | السيرفر نفسه: `GET /webhook` للتحقق، `POST /webhook` لاستقبال الرسايل، `GET /health` للمتابعة |
| `lib/handler.js` | بيقرر يرد على إيه: نص بس، مفيش echo، مفيش رد مكرر على نفس الرسالة |
| `lib/ai.js` | بيبعت المحادثة للموديل المجاني ويرجّع الرد (وفيه حاجز يمنع كلمة «أصلي» و«ضمان») |
| `lib/prompt.js` | شخصية البوت بالعربي المصري + قواعد المنع |
| `lib/messenger.js` | بيبعت الرد عن طريق Send API |
| `lib/state.js` | ذاكرة المحادثة ومنع الرد المكرر (في الرام بس) |
| `lib/order.js` | اختياري: يبعت الأوردر الكامل لرابط عندك |
| `lib/privacy.js` | صفحة سياسة الخصوصية اللي بتفتح على `/privacy` |
| `test/local-test.mjs` | اختبار كامل محلي من غير أي مفتاح حقيقي |

## 1) النشر على Render

1. اعمل حساب على [render.com](https://render.com) وسجّل دخول بـGitHub.
2. من اللوحة: **New +** → **Web Service**.
3. اختار الريبو `farha-messenger-bot` من حساب `farhh1993-max`.
4. املأ الإعدادات:
   - **Name:** `farha-messenger-bot` (الاسم بيحدد الرابط: `https://farha-messenger-bot.onrender.com`)
   - **Region:** أي واحد قريب (Frankfurt مثلًا)
   - **Branch:** `main`
   - **Runtime:** `Node`
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** `Free`
   - **Health Check Path:** `/health`
5. قبل ما تدوس Create، انزل لـ**Environment Variables** وضيف المتغيرات اللي في الجدول تحت (على الأقل `PAGE_ACCESS_TOKEN` و`VERIFY_TOKEN` و`PAGE_ID` و`OPENROUTER_API_KEY`).
6. دوس **Create Web Service**. أول نشر بياخد من دقيقة لتلاتة.
7. لما يخلص، افتح `https://<اسم-الخدمة>.onrender.com/health` — لازم ترجع `{"ok":true, ...}` وفيها `page_access_token: "set"`.

> بديل أسرع: في الملف `render.yaml` جاهز. من Render اختار **New +** → **Blueprint** وحدد الريبو، وهو هيقرأ الإعدادات ويطلب منك قيم المتغيرات.

## 2) إعدادات Meta (تطبيق ماسنجر)

1. افتح [developers.facebook.com](https://developers.facebook.com) → **My Apps** → **Create App**.
2. اختار **Other** → **Business** → اكتب اسم التطبيق → Create.
3. من **Add products** اختار **Messenger** → **Set up**.
4. **Access Tokens** → **Add or remove Pages** → اختار صفحة **فرحة** → **Generate Token** → انسخ التوكن.
   - ده اللي يتحط في `PAGE_ACCESS_TOKEN`.
   - التوكن ده مش باسورد حسابك، وممكن تلغيه في أي وقت من نفس الشاشة.
5. **Page ID**: هتلاقيه في نفس الشاشة تحت اسم الصفحة، أو من **About** بتاع الصفحة. حطه في `PAGE_ID`.
6. **App settings** → **Basic** → انسخ **App Secret** وحطه في `APP_SECRET` (ده اللي بيتأكد إن الرسايل جاية من Meta فعلًا).
   - في نفس الشاشة حط **Privacy Policy URL**: `https://<اسم-الخدمة>.onrender.com/privacy`
7. **Messenger** → **Settings** → **Webhooks** → **Add Callback URL**:
   - **Callback URL:** `https://<اسم-الخدمة>.onrender.com/webhook`
   - **Verify Token:** نفس القيمة اللي كتبتها في `VERIFY_TOKEN`
   - دوس **Verify and save**. لو ظهر خطأ، شوف اللوج في Render — غالبًا `VERIFY_TOKEN` مش متطابق.
8. بعد التحقق، **Subscribe to fields** → علّم على `messages` (وكمان `messaging_postbacks` لو حبيت).
9. اتأكد إن الصفحة مشتركة: **Messenger** → **Settings** → **Add or remove Pages** → الصفحة موجودة ومكتوب عليها Subscribed.
10. جرّب: من حسابك ابعت رسالة للصفحة، المفروض يرد خلال ثواني.

## 3) إضافة Tester

التطبيق وهو في وضع **Development** بيشتغل بس مع الأدوار اللي على التطبيق (Admin / Developer / Tester).

1. من لوحة التطبيق: **App roles** → **Roles**.
2. دوس **Add People** → اختار **Tester** → اكتب اسم أو إيميل الفيسبوك بتاع الشخص → **Add**.
3. الشخص يقبل الدعوة من: فيسبوك → **Settings & privacy** → **Settings** → **Apps and Websites** → **Requests** (أو من الرابط اللي بيوصل في الإشعار).
4. بعد القبول، الشخص ده يقدر يبعت للصفحة ويستقبل ردود.

> **مهم:** علشان أي عميل عادي (مش Tester) يبعت وتوصله ردود، التطبيق لازم يتحول **Live** ويكون معاه صلاحية `pages_messaging` معتمدة من **App Review**. قبل كده البوت شغال معاك ومع الـTesters بس.

## 4) متغيرات البيئة

| المتغير | مطلوب؟ | إيه هو |
| --- | --- | --- |
| `PAGE_ACCESS_TOKEN` | أيوه | توكن الصفحة من خطوة 2.4 |
| `VERIFY_TOKEN` | أيوه | كلمة سر عشوائية انت بتختارها، ونفسها بتتكتب في إعدادات الـwebhook |
| `PAGE_ID` | أيوه | رقم ID الصفحة |
| `APP_SECRET` | مفضّل | سر التطبيق؛ لما يتحط، السيرفر يرفض أي طلب توقيعه غلط |
| `OPENROUTER_API_KEY` | لو بتستخدم OpenRouter | مفتاح مجاني من [openrouter.ai/keys](https://openrouter.ai/keys) |
| `AI_MODEL` | لا | موديل واحد أو أكتر مفصولين بفاصلة. الافتراضي: `openrouter/free` وبعده `google/gemma-4-31b-it:free` وبعده `z-ai/glm-5.3:free` |
| `AI_BASE_URL` + `AI_API_KEY` | لا | بديل أي خدمة متوافقة مع OpenAI (مثلًا Gemini أو Groq) بدل OpenRouter |
| `ORDER_WEBHOOK_URL` | لا | لو حطيته، الأوردر الكامل بيتبعت ليه JSON |
| `PORT` | لا | Render بيحدده لوحده |
| `GRAPH_VERSION` | لا | افتراضي `v23.0` |

### استخدام Gemini أو Groq بدل OpenRouter

```
AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
AI_API_KEY=<مفتاح Gemini>
AI_MODEL=gemini-2.0-flash
```

```
AI_BASE_URL=https://api.groq.com/openai/v1
AI_API_KEY=<مفتاح Groq>
AI_MODEL=llama-3.3-70b-versatile
```

## 5) استقبال الأوردر (اختياري)

لو حطيت `ORDER_WEBHOOK_URL`، أول ما الأربع بيانات تكتمل هيتبعت POST بالشكل ده (مرة واحدة لكل عميل):

```json
{
  "store": "فرحة",
  "source": "messenger",
  "psid": "1234567890",
  "product": "بوتاجاز 5 شعلة",
  "customer_name": "إبراهيم",
  "address": "القاهرة، مدينة نصر، شارع 9",
  "phone": "01000000000",
  "received_at": "2026-12-26T12:00:00.000Z"
}
```

الرابط ده ممكن يكون بوت واتساب، أو Google Apps Script بيرفع على شيت، أو أي خدمة بتستقبل JSON.

## 6) صفحة سياسة الخصوصية

السيرفر فيه صفحة جاهزة على:

```
https://<اسم-الخدمة>.onrender.com/privacy
```

صفحة HTML عربية (RTL، متجاوبة، من غير أي ملفات أو مكتبات خارجية) بتوضح: إيه البيانات اللي بتتجمع، بتتستخدم في إيه، إنها بتتبعت لمزوّد الـAI اللي بيجهّز الرد، إنها مش بتتباع، وإزاي العميل يطلب حذف بياناته، وتاريخ آخر تحديث.

اللينك ده هو اللي يتحط في إعدادات تطبيق Meta (خطوة 2) في خانة **Privacy Policy URL**. لو غيّرت المحتوى، عدّل `lib/privacy.js` وحدّث التاريخ في آخره.

## 7) اختبار محلي

```bash
npm test
```

الاختبار بيشغّل السيرفر الحقيقي على Graph API وهمي وAI وهمي، وبيتأكد من: التحقق، رفض التوقيع الغلط، صفحة الخصوصية، الرد على النص، تجاهل الـecho، منع الرد المكرر، تجاهل الصور، الرد الثابت لما الـAI يفشل، حاجز كلمات «أصلي/ضمان»، ذاكرة المحادثة، تقسيم الرسايل الطويلة، وإرسال الأوردر مرة واحدة.

## 8) حاجات لازم تعرفها

- **Render المجاني بينام** بعد ~15 دقيقة من غير استخدام. أول رسالة بعد النوم بتتأخر ~50 ثانية، وMeta بتعيد المحاولة لوحدها.
- **الذاكرة في الرام**: تاريخ المحادثة وعلامة «الأوردر اتبعت» بيتمسحوا مع أي إعادة تشغيل أو نشر جديد. الأوردر اللي اتبعت فعلًا مش بيتكرر في نفس التشغيل، بس ممكن يتبعت تاني بعد restart.
- **حدود الموديلات المجانية على OpenRouter**: 20 طلب في الدقيقة، و50 طلب في اليوم لو الحساب مشتراش 10 دولار رصيد، و1000 في اليوم لو اشترى 10 دولار أو أكتر. بعد الحد بيرجع الرد الثابت. لو محتاج أكتر، استخدم مفتاح Gemini المجاني عن طريق `AI_BASE_URL`.
- **البوت بيرد على النص بس**. الصور والفويس والت stickers بتتسجل في اللوج ومش بيترد عليها.

## 9) الأمان

- مفيش أي مفتاح أو توكن في الكود ولا في الريبو. `.env` مستثنى في `.gitignore`.
- `APP_SECRET` بيخلي السيرفر يتحقق من توقيع `X-Hub-Signature-256` ويرفض أي طلب مش من Meta.
- `VERIFY_TOKEN` بيتقارن بطريقة آمنة (timing-safe).
- السيرفر مش بيعمل أي حاجة غير: يقرأ الرسالة، يرد عليها، وبيبعت الأوردر للرابط اللي انت محدده (لو حطيته).
