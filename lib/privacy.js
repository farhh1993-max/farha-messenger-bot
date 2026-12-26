// صفحة سياسة الخصوصية اللي بتتحط في إعدادات تطبيق Meta.
// HTML كامل، RTL، متجاوب، من غير أي مكتبات أو ملفات خارجية.
export const PRIVACY_HTML = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>سياسة الخصوصية - متجر فرحة</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 24px 16px 56px;
    font-family: "Segoe UI", Tahoma, "Noto Naskh Arabic", "Arial", sans-serif;
    line-height: 1.9;
    font-size: 17px;
    color: #1c1e21;
    background: #f6f7f9;
  }
  main {
    max-width: 720px;
    margin: 0 auto;
    background: #ffffff;
    border-radius: 14px;
    padding: 28px 22px 32px;
    box-shadow: 0 2px 14px rgba(0, 0, 0, 0.07);
  }
  h1 { font-size: 24px; margin: 0 0 4px; line-height: 1.4; }
  .sub { color: #65676b; font-size: 14px; margin: 0 0 24px; }
  h2 { font-size: 18px; margin: 26px 0 8px; }
  p, li { margin: 0 0 10px; }
  ul { padding-inline-start: 22px; margin: 0 0 10px; }
  a { color: #1b74e4; }
  .note {
    background: #f0f4ff;
    border-inline-start: 4px solid #1b74e4;
    border-radius: 8px;
    padding: 12px 14px;
    margin: 18px 0;
  }
  footer { color: #65676b; font-size: 13px; margin-top: 28px; border-top: 1px solid #e4e6eb; padding-top: 14px; }
  @media (prefers-color-scheme: dark) {
    body { background: #18191a; color: #e4e6eb; }
    main { background: #242526; box-shadow: none; }
    .sub, footer { color: #b0b3b8; }
    .note { background: #1e2a3a; }
    a { color: #4599ff; }
    footer { border-color: #3e4042; }
  }
  @media (max-width: 420px) {
    body { padding: 12px 8px 40px; font-size: 16px; }
    main { padding: 20px 14px 24px; border-radius: 10px; }
    h1 { font-size: 21px; }
  }
</style>
</head>
<body>
<main>
  <h1>سياسة الخصوصية</h1>
  <p class="sub">تطبيق ماسنجر الخاص بمتجر «فرحة» &middot; آخر تحديث: 26 ديسمبر 2026</p>

  <p>
    الصفحة دي بتوضح إزاي تطبيق ماسنجر بتاع متجر «فرحة» بيتعامل مع بيانات العملاء.
    استخدامك للصفحة أو إرسالك رسالة على ماسنجر معناه إنك موافق على اللي مكتوب هنا.
  </p>

  <h2>إيه البيانات اللي بنجمعها</h2>
  <ul>
    <li>الرسايل اللي بتبعتهلنا على ماسنجر (نص الرسالة ووقتها).</li>
    <li>البيانات اللي بتكتبها في المحادثة عشان نكمل طلبك: الاسم، ورقم الموبايل، والعنوان، والمنتج اللي بتسأل عنه.</li>
    <li>معرّف المحادثة اللي ماسنجر بيديه للتطبيق، وده اللي بيخلينا نعرف نرد على نفس الشخص.</li>
  </ul>
  <p>إحنا مش بنطلب بيانات دفع، ولا كلمات سر، ولا أي بيانات حساسة عن طريق ماسنجر.</p>

  <h2>بنستخدم البيانات في إيه</h2>
  <ul>
    <li>الرد على استفساراتك عن المنتجات والأسعار والشحن.</li>
    <li>تسجيل طلبك والتواصل معاك لتأكيد التفاصيل.</li>
    <li>تحسين جودة الردود وخدمة العملاء.</li>
  </ul>

  <h2>مين بيشوف البيانات</h2>
  <p>
    بياناتك بتتبعت لمزوّد خدمة الذكاء الاصطناعي اللي بيجهّز الرد على رسالتك، وده بيحصل بشكل تلقائي
    عشان تقدر تستلم رد في أسرع وقت. غير كده، إحنا مش بنبيع بياناتك ولا بنشاركها مع أي طرف تالت
    لأغراض تسويقية.
  </p>

  <h2>مدة الاحتفاظ</h2>
  <p>
    بنحتفظ ببيانات المحادثة للمدة اللازمة للرد على استفسارك وتنفيذ طلبك وبعدها للمتابعة لو رجعت تكلمنا.
    لو طلبت حذف بياناتك، بنشيلها.
  </p>

  <h2>حذف بياناتك</h2>
  <div class="note">
    لو عايز تعرف بياناتك اللي عندنا أو تطلب حذفها، ابعتلنا رسالة على صفحة متجر «فرحة» على فيسبوك
    واكتب فيها إنك عايز تحذف بياناتك. هنرد عليك وننفذ الطلب.
  </div>

  <h2>أمان البيانات</h2>
  <p>
    بنستخدم اتصال مشفّر بين ماسنجر والسيرفر بتاعنا، والوصول للبيانات مقصور على القائمين على المتجر
    والخدمات التقنية اللي بتشغّل التطبيق.
  </p>

  <h2>الأطفال</h2>
  <p>الخدمة موجهة للعملاء البالغين، وإحنا مش بنجمع بيانات عن قصد من الأطفال أقل من 13 سنة.</p>

  <h2>تغييرات على السياسة</h2>
  <p>
    لو حصل تغيير في السياسة دي، بنحدّث تاريخ آخر تعديل المكتوب فوق، وأي تغيير مهم بنوضحه في الصفحة.
  </p>

  <h2>التواصل</h2>
  <p>
    لأي سؤال عن الخصوصية أو عن بياناتك، كلّمنا على صفحة متجر «فرحة» على فيسبوك أو على ماسنجر.
  </p>

  <footer>آخر تحديث لهذه الصفحة: 26 ديسمبر 2026</footer>
</main>
</body>
</html>
`;
