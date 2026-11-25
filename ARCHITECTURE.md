# SIMORA — Architecture

## Stack
Next.js 15 (App Router) + TypeScript + Tailwind + next-intl (AR/EN, RTL/LTR) + Supabase (Postgres, Auth, Storage) + Recharts. Hosting: Vercel.

## Core rules
1. **Brand name** from `settings.brand_name` — one place to change SIMORA ↔ J&O.
2. **Prices never trusted from client.** `POST /api/orders` (service role) recomputes subtotal, campaign discounts, promo, shipping, total from DB, checks stock, then inserts order + items + promo redemption in one transaction.
3. **Guest checkout**: no direct DB insert from browser. Order tracking = order_number + phone via server route (rate-limited).
4. **Payments**: COD / InstaPay / Vodafone Cash = manual verification. Proof upload → private bucket `payment-proofs` → status `pending_verification` → admin marks `paid`. `payment_method` enum already includes card/bnpl/installments, disabled via `settings.payment_methods_enabled`. Add provider adapters under `lib/payments/` later.
5. **Stock**: policy in `settings.stock_policy` (`on_order` | `on_confirm`). DB trigger deducts/restores idempotently via `orders.stock_deducted`.
6. **Analytics**: SQL views/RPCs only, from `orders` + `order_items` + `expenses`. Revenue = paid/delivered totals; profit = net sales − unit_cost − shipping cost − expenses.
7. **Admin**: Supabase Auth + `staff_profiles` roles (owner/admin/staff) + middleware on `/admin/*` + RLS as the real enforcement.

## Routes
Customer: `/`, `/shop`, `/product/[slug]`, `/cart`, `/checkout`, `/order/[number]/confirmed`, `/track`, `/wishlist`, `/account`
Admin: `/admin` (dashboard), `/admin/orders`, `/admin/products`, `/admin/categories`, `/admin/customers`, `/admin/promotions`, `/admin/shipping`, `/admin/reports`, `/admin/settings`

## Phases (ship each one deployable)
1. Storefront + catalog + cart + checkout + `place_order` API
2. Admin auth + products/orders/inventory
3. Promo engine, analytics, reports, shipping, customers
4. i18n polish, perf, security review, deploy
