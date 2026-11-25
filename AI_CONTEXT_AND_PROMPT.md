# SIMORA — AI Handover Context & Prompt Guide
# سياق وبرومبت تسليم المشروع للذكاء الاصطناعي

---

## 1. البرومبت الجاهز للنسخ (Copy-Paste Prompt for AI)

> **طريقة الاستخدام**: انسخ النص أدناه وأرسله لأي نموذج ذكاء اصطناعي (مثل Claude, ChatGPT, Gemini) مع إرفاق ملف `PROJECT_GUIDE.md`.

```text
مرحباً، أنا أعمل على مشروع متجر إلكتروني مصري فاخر للأزياء باسم "سيمورا" (SIMORA).
تم بناء المشروع باستخدام:
- Next.js 16 (App Router + Turbopack)
- Supabase (PostgreSQL 15+ مع Row-Level Security و Triggers و RPCs)
- Tailwind CSS v4 + TypeScript + Recharts + Vitest

تم الانتهاء بنجاح من بناء المراحل الأربعة بالكامل:
1. المتجر الفاخر (ثنائي اللغة AR/EN + RTL، سلة محلية، تتبع بالهاتف، فلاتر متطورة للألوان والمقاسات والأسعار، ودعم الدفع عند الاستلام وإنستاباي وفودافون كاش).
2. لوحة الإدارة الكاملة /admin (صلاحيات RBAC: owner/admin/staff، إدارة الطلبات ودورة حياتها، فحص إثباتات الدفع بروابط مؤقتة، إدارة المقاسات والألوان ورفع الصور لـ Supabase Storage، وفواتير قابلة للطباعة وتصدير CSV).
3. محرك الخصومات الذري في الـ SQL (كوبونات محكمة بقفل الصفوف FOR UPDATE، عروض تلقائية، تحليلات Recharts الحقيقية، وشجرة تقارير الأرباح والمصروفات P&L Waterfall، وإدارة رسوم الشحن للـ 27 محافظة).
4. الأمان وتدقيق RLS، فهارس الأداء العالي، واختبارات آلية بالكامل (24 اختبار ناجح)، وبناء إنتاج ناجح بدون أي أخطاء أو تسريب لمفاتيح السيرفر.

مرفق معك ملف التوثيق الفني الشامل (PROJECT_GUIDE.md).

بصفتك Software Architect & Product Lead خبير:
1. قم بتحليل الوضع الحالي والميزات المنجزة وقدم تقييماً للمشروع.
2. ما هي قائمة المهام والخطوات التالية بالترتيب (Next Steps Roadmap) المطلوبة لنقل المشروع من مرحلة الكود الجاهز إلى الإطلاق الحي الناجح (Live Production Launch)؟
3. كيف نقوم بربط بوابات الدفع الإلكتروني المحلية (Paymob / ValU) وشركات الشحن والتوصيل (Bosta / Aramex) تقنياً اعتماداً على الواجهات الموجودة في المشروع؟
4. ما هي أدوات التحليلات والتسويق الرقمي (Google Tag Manager, Meta Pixel, TikTok Pixel) التي توصي بدمجها، وأين يتم وضعها؟
```

---

## 2. الملخص الفني السريع للمشروع (Executive Tech Specs)

إذا طلب منك الـ AI ملخصاً سريعاً للتقنيات والمسارات، يمكنك تزويده بالبيانات التالية:

### المسارات الرئيسية (Key Routes):
- المتجر: `/` (الرئيسية)، `/shop` (المتجر والفلاتر)، `/product/[slug]` (صفحة المنتج)، `/cart` (السلة)، `/checkout` (إتمام الطلب)، `/wishlist` (المفضلة)، `/track` (التتبع).
- الإدارة: `/admin/login` (تسجيل الدخول)، `/admin` (الداشبورد)، `/admin/orders` (الطلبات)، `/admin/products` (المنتجات)، `/admin/inventory` (المخزون والجرد)، `/admin/promotions` (الخصومات)، `/admin/shipping` (الشحن)، `/admin/expenses` (المصروفات)، `/admin/reports` (الأرباح والخسائر)، `/admin/settings` (الإعدادات).

### بوابات الجودة المؤكدة (Verified Quality Gates):
- `npx tsc --noEmit` -> **0 Errors**
- `npx eslint .` -> **0 Errors**
- `npx vitest run` -> **24 Passed Tests**
- `npm run build` -> **Exit Code 0 (All 31 routes generated)**
- `Secret Leak Audit` -> **No SUPABASE_SERVICE_ROLE_KEY in client bundles**

### الملفات التي يُنصح بإرفاقها للـ AI:
1. `C:\Simora\PROJECT_GUIDE.md` (الدليل الشامل للوظائف والمعمارية).
2. `C:\Simora\ARCHITECTURE.md` (المعمارية الأصلية للجداول والعلاقات).
3. `C:\Simora\simora-phase1\simora\docs\rls-audit.md` (مصفوفة أمان الصلاحيات).
