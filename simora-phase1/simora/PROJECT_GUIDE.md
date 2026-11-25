# SIMORA — Complete Project Guide & Documentation
# الدليل الشامل والمفصل لمشروع سيمورا للأزياء الراقية

---

## فهرس المحتويات | Table of Contents

1. [الجزء الأول: الدليل الشامل باللغة العربية](#الجزء-الأول-الدليل-الشامل-باللغة-العربية)
   - [1. نبذة عن المشروع والرؤية (Overview & Brand Identity)](#1-نبذة-عن-المشروع-والرؤية)
   - [2. المعمارية البرمجية والتقنيات المستخدمة (Tech Stack)](#2-المعمارية-البرمجية-والتقنيات-المستخدمة)
   - [3. تجربة المتجر والواجهة الأمامية (Storefront)](#3-تجربة-المتجر-والواجهة-الأمامية)
     - [الفلترة والبحث المتقدم (Advanced Filters & Facets)](#أ-الفلترة-والبحث-المتقدم)
     - [سلة المشتريات ومحرك الخصومات (Cart & Promotions)](#ب-سلة-المشتريات-ومحرك-الخصومات)
     - [إتمام الطلب وطرق الدفع المصرية (Checkout & Egyptian Payments)](#ج-إتمام-الطلب-وطرق-الدفع-المصرية)
     - [الميزات الإضافية: المفضلة وتتبع الطلبات (Wishlist & Tracking)](#د-الميزات-الإضافية)
   - [4. لوحة تحكم الإدارة الشاملة (Admin Portal)](#4-لوحة-تحكم-الإدارة-الشاملة)
     - [نظام الصلاحيات والأدوار (Role-Based Access Control)](#أ-نظام-الصلاحيات-والأدوار)
     - [إدارة ومتابعة الطلبات والفواتير (Orders Management)](#ب-إدارة-ومتابعة-الطلبات)
     - [إدارة المنتجات والأصناف وتعدد المقاسات والألوان (Catalog & Variants)](#ج-إدارة-المنتجات-والأصناف)
     - [نظام المخزون والجرد والتدقيق (Inventory & Stock Audit Engine)](#د-نظام-المخزون-والجرد-والتدقيق)
     - [إدارة الخصومات والحملات الترويجية (Promotions Engine)](#هـ-إدارة-الخصومات-والحملات)
     - [لوحة التحليلات وتقارير الأرباح والخسائر الحقيقية (Real Analytics & P&L)](#و-لوحة-التحليلات-وتقارير-الأرباح)
     - [إدارة الشحن، العملاء، التقييمات، والإعدادات (Shipping, CRM & Settings)](#ز-إدارة-الشحن-والعملاء-والإعدادات)
   - [5. الأمان وقواعد البيانات وجودة الكود (Security & Database)](#5-الأمان-وقواعد-البيانات)
2. [Part 2: English Complete Documentation](#part-2-english-complete-documentation)
   - [1. Executive Summary & Brand Concept](#1-executive-summary--brand-concept)
   - [2. System Architecture & Tech Stack](#2-system-architecture--tech-stack)
   - [3. Storefront Core Features](#3-storefront-core-features)
   - [4. Comprehensive Admin Portal](#4-comprehensive-admin-portal)
   - [5. Inventory & Stock Audit Engine](#5-inventory--stock-audit-engine)
   - [6. Real Financial P&L Analytics](#6-real-financial-pl-analytics)
   - [7. Security, RLS & Quality Gates](#7-security-rls--quality-gates)

---

# الجزء الأول: الدليل الشامل باللغة العربية

---

## 1. نبذة عن المشروع والرؤية

**سيمورا (SIMORA)** هو متجر إلكتروني مصري متكامل للأزياء الراقية (Luxury Fashion E-Commerce) تم تصميمه وتطويره بأعلى المعايير العالمية خصيصاً ليناسب طبيعة وسلوك السوق والمستهلك المصري.

### الهوية البصرية والتجربة الفاخرة
- **نظام تصميم تحريري فاخر (Editorial Aesthetic)**: يعتمد على لوحة ألوان دافئة ومتميزة تتكون من العاجي (`Ivory`)، الأسود العميق (`Ink Black`)، الرملي (`Sand`)، مع لمسات ذهبية أنيقة (`Gold`).
- **ثنائية اللغة الكاملة مع دعم الاتجاهات (Bilingual AR/EN + RTL/LTR)**: دعم كامل للغة العربية والإنجليزية دون تأخير أو وميض، مع ضبط خطوط أنيقة مناسبة للمحتوى العربي والإنجليزي.
- **التوافق التام مع الجوال**: تم تحسين جميع الشاشات لتعمل بسلاسة حتى على الشاشات الصغيرة ذات عرض 360 بكسل.

---

## 2. المعمارية البرمجية والتقنيات المستخدمة

تم بناء المنصة بالكامل باستخدام أحدث حزمة تقنية في عام 2026:

- **Next.js 16 (App Router + Turbopack)**: سرعة فائقة في التجميع والبناء وعرض الصفحات على السيرفر (SSR) مع استخدام حركات الإخراج الثابت الديناميكي.
- **Supabase (PostgreSQL + Auth + Storage + RLS)**: قاعدة بيانات علائقية قوية تعتمد على تقنية أمان الصفوف (Row-Level Security)، مع مشغلات (Triggers) ودوال ذرية (Stored Procedures/RPCs).
- **Tailwind CSS v4**: تنسيقات عصرية خفيفة الوزن تعتمد على أحدث محرك تنسيقات.
- **TypeScript**: كود برمجي موثق ومحمٍ بنسبة 100% بنظام الأنواع الصارمة بدون أخطاء.
- **Recharts**: رسوم بيانية تفاعلية تعرض مؤشرات الأداء الحقيقية بدقة ودون أي بيانات وهمية.
- **Zod**: التحقق الصارم من صحة المدخلات على مستوى الواجهة والخادم.

---

## 3. تجربة المتجر والواجهة الأمامية

### أ. الفلترة والبحث المتقدم
تم تجهيز صفحة المتجر (`/shop`) بمحرك فلاتر ذكي ومتعدد الجوانب (Faceted Search & Filters):
1. **الفلترة حسب الأقسام (Categories & Gender)**:
   - تصنيفات رئيسية: رجالي، حريمي، إكسسوارات، أو حسب أي قسم فرعي يتم إنشاؤه من الإدارة.
2. **البحث النصي الفوري (Search Query)**:
   - بحث ثنائي اللغة في الأسماء العربية والإنجليزية مع تنقية المدخلات من الرموز الخاصة.
3. **نطاق الأسعار (Price Range)**:
   - تحديد الحد الأدنى والحد الأقصى للأسعار بالجنيه المصري.
4. **المقاسات المتاحة (Dynamic Sizes)**:
   - استخراج المقاسات تلقائياً من المنتجات المعروضة (S, M, L, XL, إلخ).
5. **الألوان (Dynamic Colors)**:
   - فلترة حسب الألوان المتوفرة مع إظهار الدوائر اللونية بدرجاتها الفعلية.
6. **حالة التوفر (In-Stock Only)**:
   - خيار سريع لإخفاء المنتجات المنتهية من المخزن وعرض المتوفر فقط.
7. **الترتيب (Sorting Options)**:
   - الأحدث، الأكثر مبيعاً (Popular)، السعر من الأقل للأعلى، والسعر من الأعلى للأقل.

---

### ب. سلة المشتريات ومحرك الخصومات
1. **سلة مشتريات محفوظة (Persistent Cart)**:
   - السلة تعمل محلياً ومحفوظة حتى بعد إغلاق المتصفح.
   - التحقق من الحد الأقصى للمخزون لكل مقاس ولون لمنع إضافة كميات غير متوفرة.
2. **محرك الخصومات والكوبونات الذري**:
   - إمكانية إدخال كود الخصم في صفحة الدفع ومعاينته فوراً.
   - حماية من المحاولات المتكررة (Rate Limited: 10 طلبات في الدقيقة لكل IP).
   - التحقق من صلاحية الكود: غير منتهٍ، نشط، تجاوز الحد الأدنى للطلب، تطبيق النسبة المئوية أو القيمة الثابتة، والالتزام بالحد الأقصى للخصم (Cap).
   - تطبيق الخصم النهائي يتم دائماً على الخادم وداخل قاعدة البيانات لضمان عدم التلاعب.
3. **استرجاع السلات المتروكة (Abandoned Cart Capture)**:
   - تسجيل بيانات السلة فقط عند موافقة العميل الصريحة (Consent Checkbox) لمتابعتها تسويقياً لاحقاً.

---

### ج. إتمام الطلب وطرق الدفع المصرية
تم تصميم صفحة الدفع (`/checkout`) خصيصاً لتلائم السوق المصري:
1. **التحقق من رقم الهاتف المصري**:
   - قبول الأرقام بجميع الصيغ (`010...`، `+2011...`، `2012...`، أرقام تحتوي مسافات أو شرطات، وكذلك الأرقام المكتوبة بالأرقام الهندية/العربية `٠١٠...`).
   - تنقية وتحويل الرقم آلياً إلى الصيغة القياسية: `01XXXXXXXXX`.
2. **حساب الشحن الدقيق حسب المحافظة**:
   - ربط آلي بجدول المحافظات الـ 27؛ حيث يتم تحديث قيمة الشحن ووقت التوصيل المتوقع فور اختيار المحافظة والمنطقة.
   - دعم الشحن المجاني التلقائي عند تجاوز قيمة الطلب حداً معيناً يتم ضبطه من الإدارة.
3. **طرق الدفع المتوفرة**:
   - **الدفع عند الاستلام (COD)**: الخيار الأكثر شعبية في مصر، لا يتطلب أي خطوات إضافية.
   - **إنستاباي (InstaPay)**: عرض عنوان الدفع (IPA) واسم المستفيد، مع إمكانية رفع لقطة شاشة لإثبات التحويل مباشرة من المتصفح وحفظها في باكت خاص ومحمي.
   - **فودافون كاش (Vodafone Cash)**: إظهار رقم المحفظة وتعليمات التحويل مع رفع صورة الإيصال.
   - **بوابات البطاقات والدفع بالتقسيط (Paymob / ValU)**: واجهات برمجية مهيأة بالكامل وجاهزة للربط فور إدخال مفاتيح الربط الحية.

---

### د. الميزات الإضافية
- **قائمة الرغبات (Wishlist)**:
  - زر تفاعلي بحركة ناعمة لحفظ المنتجات المفضلة محلياً في صفحة خاصة (`/wishlist`).
- **المنتجات المشاهدة مؤخراً (Recently Viewed)**:
  - شريط ديناميكي يظهر أسفل صفحة كل منتج يعرض آخر القطع التي تصفحها العميل لتسهيل العودة إليها.
- **تتبع الطلبات الفوري (`/track`)**:
  - إمكانية استعلام العميل عن طلبه برقم الطلب (مثل `SIM-2026-0042`) ورقم الهاتف.
  - حماية تامة: لا يمكن لأي شخص رؤية تفاصيل الطلب إلا إذا أدخل رقم الهاتف المطابق تماماً للطلب.

---

## 4. لوحة تحكم الإدارة الشاملة (Admin Portal)

توجد لوحة التحكم في المسار `/admin` وتتميز بواجهة احترافية متوافقة مع الجوال وتدعم اللغتين مع نظام حماية متعدد الطبقات.

```
/admin
├── Dashboard (لوحة المؤشرات والرسوم البيانية)
├── Orders (إدارة الطلبات، الحالات، والفواتير)
├── Products (إدارة المنتجات، المقاسات، الألوان، والصور)
├── Categories (إدارة الأقسام وتصنيفاتها)
├── Inventory (إدارة المخزون، الجرد، والتعديل اليدوي)
├── Promotions (أكواد الخصم والحملات الترويجية)
├── Reviews (مراجعة واعتماد تقييمات العملاء)
├── Customers (سجل العملاء وإحصائيات مشترياتهم)
├── Shipping (إدارة رسوم ومناطق شحن المحافظات الـ 27)
├── Expenses (تسجيل المصروفات التشغيلية لحساب صافي الربح)
├── Reports (شجرة الأرباح والخسائر P&L المفصلة)
└── Settings (بيانات المتجر، حسابات إنستاباي وفودافون كاش، وسياسة المخزون)
```

---

### أ. نظام الصلاحيات والأدوار (RBAC)
يتم تقسيم مسؤولي النظام إلى 3 مستويات دقيقة:
1. **المالك (`owner`)**:
   - صلاحيات كاملة ومطلقة على كل أقسام النظام، بما في ذلك إدارة الأدوار وحسابات الموظفين والإعدادات الحساسة.
2. **المشرف العام (`admin`)**:
   - صلاحيات كاملة على المنتجات، الطلبات، أكواد الخصم، أسعار الشحن، تقارير الأرباح والمصروفات، والمخزون.
3. **الموظف التشغيلي (`staff`)**:
   - صلاحيات تشغيلية محددة: استقبال وتعديل الطلبات، تعديل المنتجات والمخزون، مراجعة التقييمات، والاطلاع على العملاء.
   - **محظور تماماً من دخول**: تقارير الأرباح والخسائر، تسجيل المصروفات، تعديل أسعار الشحن، إعدادات المتجر الحساسة، وإدارة الكوبونات.

---

### ب. إدارة ومتابعة الطلبات
- **البحث والفلترة**: بحث فوري برقم الطلب، اسم العميل، أو رقم هاتفه، مع فلترة مجمعة حسب الحالة وحالة الدفع وطريقة الدفع.
- **آلة الحالات والانتقالات المحمية (Order State Machine)**:
  - 9 حالات للطلب: `new` → `confirmed` → `processing` → `shipped` → `delivered` مع حالات الاستثناء `cancelled` و `returned` و `on_hold`.
  - النظام يمنع الانتقالات العكسية غير المنطقية برمجياً (مثلاً لا يمكن تحويل طلب `delivered` إلى `new`).
- **فحص إثباتات الدفع بالروابط الموقعة (Signed URLs)**:
  - عند اختيار إنستاباي أو فودافون كاش، يظهر زر في تفاصيل الطلب لعرض صورة التحويل عبر رابط مؤقت ينتهي خلال 15 دقيقة، مع أزرار مباشرة لقبول الدفع (`Mark as Paid`) أو رفضه.
- **بيانات شركة الشحن ورقم البوليصة**:
  - إمكانية إدخال اسم شركة الشحن ورقم التتبع وإرساله داخلياً.
- **طباعة الفاتورة الفاخرة (`/invoice`)**:
  - صفحة فاتورة مخصصة بتصميم طباعة دقيق (Print CSS) جاهزة للطباعة أو الحفظ كـ PDF ومرفقة بباركود وتفاصيل الطلب.
- **تصدير إكسل / CSV**:
  - تصدير كامل بيانات الطلبات المفلترة بملف CSV بترميز UTF-8 BOM لضمان قراءة النصوص العربية في برنامج Microsoft Excel بشكل صحيح.

---

### ج. إدارة المنتجات والأصناف
- **إضافة وتعديل متكامل**:
  - الاسم والوصف بالعربية والإنجليزية، والـ Slug التعريفي.
  - السعر الأصلي، سعر العرض (Sale Price)، وسعر التكلفة (Unit Cost) لحساب هوامش الربح.
  - تحديد حالة المنتج (نشط / مسودة / أرشيف) مع وسوم "مميز" (Featured) و"الأكثر مبيعاً" (Best Seller).
- **رفع الصور المتعددة**:
  - رفع الصور مباشرة إلى باكت `product-images` في Supabase مع التحقق من نوع وحجم الملف وترتيب العرض.
- **إدارة المتغيرات (Variants)**:
  - إنشاء أي عدد من المقاسات والألوان لكل منتج مع تحديد كود الـ SKU ولون الـ Hex وكمية المخزون لكل توليفة.
- **الحماية من الحذف الخاطئ**:
  - المنتجات التي تحتوي على طلبات سابقة لا يمكن حذفها نهائياً لتفادي تلف التقارير التاريخية، وإنما يتم تحويلها إلى الأرشيف بأمان.

---

### د. نظام المخزون والجرد والتدقيق (Inventory & Audit)
هذا النظام يمثل القلب النابض لإدارة المستودعات في سيمورا:
1. **سياسات خصم المخزون القابلة للضبط**:
   - **الخصم عند التأكيد (`on_confirm`)**: الخيار الموصى به لسوق الدفع عند الاستلام، حيث لا يُخصم المخزون إلا عندما يقوم فريق خدمة العملاء بتأكيد جدية الطلب.
   - **الخصم عند إنشاء الطلب (`on_order`)**: خصم المخزون فور قيام العميل بالطلب.
2. **محرك الخصم الذاتي والاسترجاع**:
   - عند إلغاء الطلب (`cancelled`) أو إرجاعه (`returned`)، يقوم النظام آلياً باسترجاع قطع المخزون دون تدخل يدوي.
   - حماية تامة من الخصم المزدوج (Idempotent Trigger) بفضل مشغلات قاعدة البيانات المحمية.
3. **تنبيهات انخفاض المخزون (Low-Stock Alert)**:
   - تحديد حد أدنى عام أو مخصص للمخزون (افتراضياً 5 قطع)، وظهور شارة تحذير صفراء على المنتجات التي قاربت على النفاد، مع عداد تنازلي للعميل في المتجر لخلق دافع الشراء الفوري (Urgency).
4. **شاشة الجرد والتعديل اليدوي (Manual Stock Adjustment)**:
   - إمكانية البحث عن أي مقاس ولون لأي منتج وتعديل رصيده مباشرة بزيادة أو نقصان.
   - **سجل تدقيق إلزامي (Audit Trail)**: كل حركة تعديل يدوي تتطلب تحديد السبب (جرد دوري، تلف بضاعة، مرتجع بدون طلب، وصول شحنة تصنيع)، ويتم تسجيل اسم الموظف والتاريخ والكمية قبل وبعد في جدول `inventory_logs`.

---

### هـ. إدارة الخصومات والحملات
- **أكواد الخصم (Promo Codes)**:
  - إنشاء أكواد بنسبة مئوية (مثل 15%) أو مبلغ مقطوع (مثل 100 جنيه).
  - تحديد الحد الأدنى للطلب، الحد الأقصى لمبلغ الخصم، تاريخ البدء والانتهاء، والحد الأقصى لعدد مرات الاستخدام الإجمالي ولكل عميل.
  - إحصائيات حية لكل كود: عدد مرات الاستخدام، إجمالي مبالغ الخصم الممنوحة، وإجمالي المبيعات المحققة من الكود.
- **الحملات الترويجية التلقائية (Campaigns)**:
  - إنشاء عروض تطبق تلقائياً في السلة دون الحاجة لكتابة كود (على مستوى المتجر بالكامل، أو قسم محدد، أو منتجات بعينها).

---

### و. لوحة التحليلات وتقارير الأرباح الحقيقية
تم بناء جميع لوحات المتابعة لتعتمد على حسابات رياضية دقيقة من قاعدة البيانات مباشرة (بدون أي بيانات افتراضية أو وهمية):
1. **شجرة تقرير الأرباح والخسائر (P&L Waterfall)**:
   - **إجمالي المبيعات (GMV)**: مجموع الطلبات المؤكدة والمدفوعة.
   - **(-) الخصومات الممنوحة**: خصومات الكوبونات والحملات.
   - **(=) صافي المبيعات (Net Sales)**.
   - **(-) تكلفة البضاعة المباعة (COGS)**: محسوبة بناءً على سعر التكلفة لكل قطعة خرجت من المخزن.
   - **(=) إجمالي هامش الربح (Gross Margin)**.
   - **(-) المصروفات التشغيلية (OpEx)**: مأخوذة من جدول المصروفات المسجلة.
   - **(=) صافي الربح الفعلي (Net Profit)**.
2. **الرسوم البيانية التفاعلية (Recharts)**:
   - منحنى الإيرادات والطلبات اليومي.
   - رسم بياني لتوزيع الطلبات حسب الحالة.
   - فلاتر زمنية سريعة: اليوم، آخر 7 أيام، آخر 30 يوماً، هذا الشهر، الشهر الماضي، أو تحديد تاريخ مخصص.
3. **تسجيل المصروفات (Expenses Manager)**:
   - تسجيل إيجارات، رواتب، مصاريف تسويق، أو شحن ومصاريف تغليف، لضمان دقة صافي الأرباح.

---

### ز. إدارة الشحن، العملاء، والإعدادات
- **إدارة المحافظات والأسعار**:
  - تعديل سعر الشحن ووقت التوصيل وحد الشحن المجاني لكل محافظة من المحافظات الـ 27 دون الحاجة لتعديل أي سطر برمجي.
- **دليل العملاء (Customer CRM)**:
  - جدول بالعملاء المسجلين، إجمالي ما أنفقوه، عدد طلباتهم، تاريخ آخر طلب، وحالة موافقتهم على الرسائل التسويقية.
- **مراجعة التقييمات (Reviews Moderation)**:
  - التقييمات الجديدة تظل في حالة انتظار (`Pending`) حتى تتم مراجعتها واعتمادها من الإدارة لتظهر في صفحة المنتج.
- **إعدادات المتجر العامة**:
  - اسم البرانْد، رقم الواتساب لخدمة العملاء، الروابط الاجتماعية، بيانات حسابات الدفع الرقمية، وضبط سياسة المخزون وحد التحذير.

---

## 5. الأمان وقواعد البيانات وجودة الكود

### سياسات الأمان وتدقيق البيانات (RLS Audit)
- جميع جداول النظام تخضع لسياسات أمان صارمة (Row-Level Security).
- يمنع الزوار غير المسجلين (`anon`) منعاً باتاً من قراءة بيانات الطلبات، العملاء، المصروفات، أو إعدادات الحسابات الحساسة.
- جميع دوال السيرفر الحساسة (`place_order`, `validate_promo_code`, `adjust_variant_stock`) تعمل بصلاحية `SECURITY DEFINER` مع تثبيت مسار البحث `set search_path = public` لمنع هجمات الحقن.

### الترويسات الأمنية وحماية المفاتيح
- تم ضبط ترويسات الأمان في `next.config.mjs`:
  - `X-Frame-Options: DENY` (لمنع هجمات Clickjacking).
  - `X-Content-Type-Options: nosniff`.
  - `Referrer-Policy: strict-origin-when-cross-origin`.
- تم فحص وتأكيد عدم وجود مفتاح السيرفر `SUPABASE_SERVICE_ROLE_KEY` داخل أي ملف يتم إرساله لمتصفح العميل.

### الفهارس وتحسين الأداء (Performance Indexes)
- يحتوي ملف `phase4.sql` على فهارس مركبة ومحسنة لتسريع عمليات البحث في الطلبات، والتحقق من الأرقام، وتصفح المخزون في أجزاء من الثانية حتى مع وجود آلاف السجلات.

---

# Part 2: English Complete Documentation

---

## 1. Executive Summary & Brand Concept

**SIMORA** is an enterprise-grade luxury Egyptian fashion e-commerce application engineered with the highest performance, security, and architectural standards. It caters specifically to the Egyptian luxury market while upholding international digital commerce benchmarks.

### Core Visual Language & UX
- **Editorial Luxury Identity**: Curated aesthetic utilizing an Ivory, Deep Ink, Sand, and Muted Gold color palette with generous whitespace and refined serif/sans-serif typography.
- **Full Bilingual Capabilities (AR/EN + RTL/LTR)**: Instant bidirectional language switching with no hydration mismatch or layout shifts.
- **Fluid Mobile Performance**: Fully responsive layout optimized for mobile screens down to 360px viewport width.

---

## 2. System Architecture & Tech Stack

| Layer | Technology | Key Purpose |
|---|---|---|
| **Framework** | Next.js 16 (App Router + Turbopack) | High-speed server-side rendering, streaming, and modern routing |
| **Database & Auth** | Supabase (PostgreSQL 15+) | Enterprise ACID compliance, Row-Level Security (RLS), Triggers & RPCs |
| **Authentication** | `@supabase/ssr` + Edge Proxy | Cookie-based session validation with role-based access control |
| **Styling** | Tailwind CSS v4 | High-performance compiled styling |
| **Type Safety** | TypeScript 5 (Strict Mode) | Zero type errors, end-to-end typed schemas |
| **Input Validation** | Zod 3 | Strict runtime payload verification on client & server |
| **Analytics Engine** | Recharts | Dynamic client-side visualization backed by live SQL queries |
| **Testing** | Vitest | Comprehensive test suite (24/24 passing tests) |

---

## 3. Storefront Core Features

### A. Dynamic Faceted Catalog (`/shop`)
- **Gender & Category Trees**: Men, Women, Accessories, and custom database-driven categories.
- **Bilingual Free-Text Search**: Sanitized queries matching Arabic and English product titles.
- **Price Range Bounds**: Dynamic numeric range filtering (min/max EGP).
- **Attribute Faceting**: Automated extraction of available sizes (S, M, L, XL, etc.) and color swatches with accurate hex rendering.
- **Availability Toggle**: Instant filtering of out-of-stock items.
- **Sorting Modes**: Newest arrivals, popularity (sales volume), price ascending, and price descending.

### B. Cart & Atomic Promotions Engine
- **Persistent Client Cart**: Retains selected variants, quantities, and pricing across sessions.
- **Race-Safe Promo Engine**:
  - Validation endpoint rate-limited to 10 requests/minute per IP.
  - Verification includes: active status, scheduling window, minimum order subtotal, discount type (percentage vs fixed amount), and maximum discount cap.
  - Final discount and totals are strictly re-calculated inside PostgreSQL with row-level locks (`FOR UPDATE`) to prevent race conditions during checkout spikes.
- **Abandoned Cart Recovery**: Optional data capture triggered strictly when customers explicitly check the consent box.

### C. Egyptian-Optimized Checkout (`/checkout`)
- **Egyptian Mobile Number Normalization**:
  - Automatically parses standard digits, international prefixes (`+20`), spaces, hyphens, and Arabic-Indic numerals (`٠١٠...`).
  - Standardizes all numbers into `01XXXXXXXXX` format.
- **Governorate-Based Shipping Matrix**:
  - Live calculation of delivery fees and estimated transit times across all 27 Egyptian governorates.
  - Free shipping threshold detection and automatic discount application.
- **Localized Payment Options**:
  - **Cash on Delivery (COD)**: Frictionless native placement.
  - **InstaPay**: Displays merchant IPA handle and beneficiary name; supports instant screenshot upload to a private Supabase bucket.
  - **Vodafone Cash**: Displays merchant mobile wallet details with proof upload.
  - **Card / BNPL Gateway Adapters**: Modular architecture in `lib/payments/` prepared for direct Paymob / ValU activation.

### D. Customer Utilities
- **Wishlist (`/wishlist`)**: Client-side persisted wishlisting with real-time badge counters in the navigation bar.
- **Recently Viewed Items**: Contextual carousel on product detail pages recalling browsing history.
- **Order Tracking (`/track`)**: Secure lookup requiring exact matching of Order Number and normalized Customer Phone.

---

## 4. Comprehensive Admin Portal (`/admin`)

The administration interface is fully secured under the `/admin` path and restricted to verified personnel.

### A. Role-Based Access Control (RBAC)
- **owner**: Unrestricted access, staff profile creation, and store credential updates.
- **admin**: Full operational, promotional, and financial oversight.
- **staff**: Restricted strictly to operational duties (Orders, Catalog, Inventory, Reviews, and Customers). Financial reports, expense tracking, shipping rates, and store credentials are hard-blocked.

### B. Orders Management (`/admin/orders`)
- **Multi-Filter Search**: Search by order number, customer name, phone, combined with status, payment method, and date filters.
- **State Machine Protection**: Prevents illogical status regression (e.g. `delivered` cannot move back to `new`).
- **InstaPay & Vodafone Proof Viewer**: Generates 15-minute temporary signed URLs to inspect transaction screenshots securely from the private bucket.
- **Printable Invoices (`/admin/orders/[id]/invoice`)**: Custom invoice page with print-optimized CSS for warehouse dispatch.
- **CSV Data Export**: UTF-8 BOM CSV exports compatible with Excel for logistics reconciliation.

### C. Catalog Management (`/admin/products`)
- Bilingual naming, descriptions, and URL slugs.
- Unit cost, retail price, and sale price tracking.
- Multi-variant matrix (Size, Color, Color Hex, Stock, and SKU).
- Direct multi-image upload to the `product-images` storage bucket.
- Non-destructive archiving for products linked to existing customer orders.

---

## 5. Inventory & Stock Audit Engine

SIMORA includes an enterprise-grade stock control system:

1. **Configurable Stock Deduction Policies**:
   - `on_confirm`: Stock is deducted when customer service verifies and moves an order to `confirmed` (recommended for COD).
   - `on_order`: Stock is deducted immediately upon checkout placement.
2. **Automated Stock Restoration**:
   - Moving an order to `cancelled` or `returned` automatically restores variant inventory quantities via database triggers.
   - Triggers are strictly idempotent and prevent double-deduction or duplicate restoration.
3. **Low-Stock Alerts**:
   - Real-time warnings when items reach the low-stock threshold (default: 5 units).
4. **Manual Stock Adjustments & Audit Logs (`/admin/inventory`)**:
   - Direct stock corrections require a standardized reason (e.g., periodic audit, damaged goods, supplier restock).
   - All manual changes are committed atomically and recorded in `inventory_logs` with the responsible staff member's ID and timestamp.

---

## 6. Real Financial P&L Analytics

Zero hardcoded numbers or mock data. All metrics are computed in real time from PostgreSQL records:

### Financial P&L Waterfall
$$\text{Gross Merchandise Value (GMV)} - \text{Discounts} = \text{Net Sales}$$
$$\text{Net Sales} - \text{Cost of Goods Sold (COGS)} = \text{Gross Margin}$$
$$\text{Gross Margin} - \text{Operating Expenses (OpEx)} = \text{Net Profit}$$

- **Operational Expenses Manager (`/admin/expenses`)**: Tracks overhead costs (rent, salaries, marketing spend, packaging).
- **Interactive Recharts Visualizations**: Dynamic revenue trends and status distribution charts filterable by Today, 7D, 30D, Current Month, Previous Month, and Custom Date Ranges.

---

## 7. Security, RLS & Quality Gates

### Security & Row-Level Security
- Every table has RLS enabled with explicit access controls.
- Anonymous visitors cannot read orders, customers, promo codes, settings, or expenses.
- All high-privilege functions (`place_order`, `validate_promo_code`, `adjust_variant_stock`) execute with `SECURITY DEFINER` and `set search_path = public`.
- Next.js Edge proxy and server actions independently authenticate user sessions against `staff_profiles`.

### Quality Verification Checklist

```bash
# 1. Automated Test Suite (24 passing unit & integration tests)
npm test

# 2. Strict Type Check (Zero TypeScript errors)
npx tsc --noEmit

# 3. Code Linter (Zero ESLint errors)
npx eslint .

# 4. Production Build (All 31 static and dynamic routes compiled)
npm run build
```

---
*SIMORA — Engineered for Luxury, Scalability, and Performance.*
