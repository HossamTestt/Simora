# SIMORA Security & Row-Level Security (RLS) Audit

This document outlines the Row-Level Security (RLS) matrix, function privileges, and data exposure controls implemented across SIMORA.

---

## 1. Data Classification & Access Matrix

| Table | Anon Access | Authenticated (Customer) | Staff / Admin / Owner | Service Role | Notes |
|---|---|---|---|---|---|
| `categories` | SELECT (active only) | SELECT (active only) | ALL (via RLS / admin RPC) | ALL | Public catalog |
| `products` | SELECT (active only) | SELECT (active only) | ALL | ALL | Public catalog |
| `product_variants` | SELECT | SELECT | ALL | ALL | Inventory quantities |
| `product_images` | SELECT | SELECT | ALL | ALL | Public images |
| `governorates` | SELECT (active only) | SELECT (active only) | ALL | ALL | Shipping fee matrix |
| `cities` | SELECT (active only) | SELECT (active only) | ALL | ALL | Shipping locations |
| `settings` | SELECT (public keys only) | SELECT (public keys only) | ALL (admin/owner only) | ALL | Private keys (payment creds) hidden |
| `orders` | **NO DIRECT ACCESS** | Own orders (if authenticated) | ALL (staff view, admin manage) | ALL | Order mutations go through `place_order()` RPC |
| `order_items` | **NO DIRECT ACCESS** | Own items | ALL | ALL | Protected under order parent |
| `order_events` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | ALL | ALL | Internal audit trail |
| `reviews` | SELECT (approved only) | SELECT (approved only) + INSERT (pending) | ALL (moderation approve/delete) | ALL | Reviews are unapproved on creation |
| `promo_codes` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | ALL (admin/owner) | ALL | Validated exclusively through RPC |
| `promo_redemptions` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | SELECT | ALL | Written only by `place_order()` |
| `campaigns` | SELECT (active & scheduled) | SELECT | ALL (admin/owner) | ALL | Automatic campaign discounts |
| `staff_profiles` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | SELECT (staff), ALL (owner) | ALL | Stores staff roles |
| `inventory_logs` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | SELECT (staff), INSERT (audit) | ALL | Audit log for stock changes |
| `expenses` | **NO DIRECT ACCESS** | **NO DIRECT ACCESS** | ALL (admin/owner only) | ALL | P&L operational costs |
| `newsletter_subscribers` | INSERT (anon subscribe) | INSERT | ALL (export/view) | ALL | Marketing list |

---

## 2. Sensitive Data & Storage Buckets

### A. Storage Buckets
1. **`product-images` (Public)**:
   - Read: Public (`anon`, `authenticated`)
   - Write: `staff` only (via service client checking staff profile)
   - Size limit: 5MB per file, allowed MIME types: `image/jpeg`, `image/png`, `image/webp`.

2. **`payment-proofs` (Private)**:
   - Read: **Forbidden for anon**. Accessible only to staff via short-lived signed URLs (15-minute expiry).
   - Write: Allowed during checkout for InstaPay/Vodafone Cash screenshot uploads with random UUID naming.

### B. Environment & API Keys
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`: Safe for client-side bundle. Only has access to tables where RLS permits public read.
- `SUPABASE_SERVICE_ROLE_KEY`: **Strictly server-side**. Verified never exported to client-side bundles or `NEXT_PUBLIC_*` prefixes.

---

## 3. SECURITY DEFINER RPC Hardening

All database RPCs executed with elevated privileges have explicit schema search path lockdown:
1. `place_order(payload jsonb)`:
   - `SECURITY DEFINER set search_path = public`
   - Atomically locks promo code row with `FOR UPDATE` to prevent race conditions.
   - Calculates subtotal, discounts, and shipping server-side.
   - Validates stock and reduces quantity atomically.
2. `validate_promo_code(code, phone, subtotal)`:
   - `SECURITY DEFINER set search_path = public`
   - Does not leak usage counts or discount algorithms to client.
3. `adjust_variant_stock(variant_id, qty_delta, reason, staff_id, staff_name)`:
   - `SECURITY DEFINER set search_path = public`
   - Atomically updates stock and writes to `inventory_logs`.
4. `create_first_owner(user_id, display_name)`:
   - `SECURITY DEFINER set search_path = public`
   - Restricted to `service_role` execution.

---

## 4. Middleware & Proxy Protection

- `/admin/*`: Protected at proxy/edge level (`proxy.ts` / `middleware.ts`). Unauthenticated visitors are redirected to `/admin/login`.
- Server Action Defense in Depth: Every action under `app/admin/(authenticated)/**` re-validates the user session against `staff_profiles` using `requireStaff()` or `requireAdmin()`.
