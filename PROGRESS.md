# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-29 15:05 (Cairo time)
> Branch: `pos` | Last commit: `07e657f` (feat: Owner Dead Stock & Size-Curve analytics)

---

## Commands to run tests & builds
```powershell
Set-Location C:\Simora\simora-phase1\simora
npx vitest run           # unit tests (30/30 ✅)
npx tsc --noEmit         # Next.js type checks (0 errors ✅)
npx next build           # production build

Set-Location C:\Simora\apps\pos
npx tsc --noEmit         # POS type checks (0 errors ✅)
npm run build:exe        # Rebuild Universal Windows POS Installer
```

---

## Multi-Tenant SaaS Milestones Complete ✅

### 1. المحور الأول: حماية الاشتراكات والتراخيص (Licensing & Subscriptions)
- **فحص الترخيص السحابي**: الـ POS يستدعي `validate_pos_license` دورياً للتأكد من أن المتجر ليس معلقاً (`suspended`).
- **مهلة الـ 14 يوماً بدون اتصال (Offline Grace Period)**: إذا انقطع الإنترنت أكثر من 14 يوماً، يوقف الـ POS عمليات البيع الجديدة ويطلب الاتصال بالإنترنت للتحقق.
- **إيقاف المبيعات عند التعليق (Read-Only Mode)**: يظهر بانر أحمر واضح في شاشة الـ POS ويعطل زر التحصيل وتأكيد البيع فور إيقاف الحساب.

### 2. المحور الثاني: تخصيص الفواتير وإعدادات الفرع (Thermal Receipt Customization)
- **عزل إعدادات الفرع بالكامل**: تحديث جدول `settings` في Next.js ليعمل حصراً بـ `(tenant_id, key)`.
- **شاشة الإعدادات `/admin/settings`**: دعم حفظ وتخصيص:
  - اسم المتجر / الفرع (`brand_name`).
  - ترويسة الفاتورة (`receipt_header`).
  - رسالة أسفل الفاتورة (`receipt_footer`).
  - سياسة الاستبدال والاسترجاع (`return_policy`).
  - عرض ورق الطابعة الحرارية (`paper_width`: 80mm أو 58mm).
- **الطباعة الفورية في الـ POS**: تنزيل الإعدادات ومزامنتها وطباعتها على الإيصال الحراري بدقة.

### 3. المحور الثالث: تقارير المالك والتحليلات المتقدمة (Owner Analytics)
- **شاشة التحليلات `/admin/reports/analytics`**:
  - **تقرير الرواكد (Dead Stock)**: كشف وحساب كل قطعة لها رصيد بالمخزن ولم تسجل أي حركة بيع، مع حساب إجمالي رأس المال المعطل بدقة بالجنيه.
  - **منحنى توزيع المقاسات (Size-Curve & Demand)**: مقارنة فورية بين الرصيد المتبقي في المخزن لكل مقاس (`M`, `L`, `XL`, ...) وحجم المبيعات الفعلي له لتحديد نواقص المخزون الأكثر طلباً.

---

## Universal Windows POS Installer
- الحزمة المحدثة:
  📁 `C:\Simora\apps\pos\release\SIMORA POS-Setup-0.1.0.exe` (تاريخ الإنشاء: 11/29/2026).
