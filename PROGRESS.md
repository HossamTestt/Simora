# SIMORA POS — PROGRESS.md
> Last updated: 2026-11-27 22:19 (Cairo time)
> Branch: `pos` | Last commit: `0de4929` (feat: direct Dashboard account login on POS)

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

## Authentication & Multi-Tenant Model Update

- **POS Login Interface**: الآن يطلب **البريد الإلكتروني وكلمة المرور** الخاصة بحسابات الـ Dashboard المسجلة مباشرة لكل فرع / كاشير.
- **التزامن التلقائي**: فور تسجيل الدخول، يتعرف الـ POS على هوية المتجر والفرع (`tenant_id`)، ويقوم فوراً بسحب الكتالوج والمخزون الحقيقي المعزول للفرع وحفظه محلياً في الـ Dexie Database.
- **الأجهزة والمخزون**: تم إدخال 10 قطع ملابس رجالي أساسية لفرع التجمع مع باركود وأرصدة كاملة، وتم ربط حساب `tagamoa@simora.shop` كـ Owner لهذا الفرع.

---

## Universal POS Installer

- **ملف التثبيت المحدث**:
  📁 `C:\Simora\apps\pos\release\SIMORA POS-Setup-0.1.0.exe` (تاريخ الإنشاء: 10:19 PM).
