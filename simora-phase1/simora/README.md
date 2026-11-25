# SIMORA — Premium Egyptian Fashion E-Commerce

SIMORA is a luxury bilingual (Arabic/English + RTL) e-commerce platform built for the Egyptian market. Built with Next.js 16 (App Router + Turbopack), Supabase (PostgreSQL, Storage, Auth & RLS), Tailwind CSS v4, and Recharts.

---

## 1. Quick Start

### Prerequisites
- Node.js 20+ (Node.js 22+ recommended)
- Supabase Project (PostgreSQL database & Storage buckets)

### Environment Variables
Configure your `.env.local` file with the following variables:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="eyJhbGciOi..."
SUPABASE_SERVICE_ROLE_KEY="eyJhbGciOi..."

# Site URL for SEO & Sitemaps
NEXT_PUBLIC_SITE_URL="https://simora.fashion"
```

> **Security Note:** `SUPABASE_SERVICE_ROLE_KEY` is strictly server-side. It is never exposed to client bundles or browser code.

---

## 2. Database Migration Order

To set up the database schema, security policies, triggers, and functions, execute the SQL files in the Supabase SQL Editor in the following order:

1. `schema.sql` — Core tables (categories, products, variants, orders, items, shipping, settings).
2. `phase1.sql` — Storefront triggers, initial views, and indexes.
3. `phase2.sql` — Stock trigger fix (`trg_order_status` set to AFTER UPDATE), `inventory_logs`, `adjust_variant_stock()`, `product-images` storage bucket, and `create_first_owner()` RPC.
4. `phase3.sql` — Promo code engine, campaign discounts, and race-safe atomic `place_order()` function with row-locking.
5. `phase4.sql` — Production performance indexes (orders, variants, promo redemptions, expenses) and security lockdown.
6. `seed.sql` — Default initial categories, governorates shipping fees, and store settings.

---

## 3. Creating the First Admin / Owner Account

Public registration for staff is disabled. To create the first Owner account:

1. In Supabase Dashboard, go to **Authentication -> Users** and click **Add user** (Create user with Email & Password).
2. Copy the newly created user's **User UID** (UUID).
3. In Supabase SQL Editor, run:
   ```sql
   SELECT create_first_owner('PASTE_USER_UUID_HERE', 'Founder Name');
   ```
4. Log in at `https://your-domain.com/admin/login` using those credentials.

### Staff Role Hierarchy
- **owner**: Full unrestricted access, user role management, system settings.
- **admin**: Full access to catalog, orders, promotions, reports, and expenses.
- **staff**: Restricted operational access: Orders, Products, Inventory, Reviews, Categories, and Customers. (No access to Promotions, Shipping fees, Store Settings, Expenses, or Financial Reports).

---

## 4. Testing & Verification

The test suite validates order validation, promo calculations, stock transitions, admin security, and tracking security:

```bash
# Run automated test suite
npm test

# Type check
npx tsc --noEmit

# Lint check
npx eslint .

# Production build
npm run build
```

---

## 5. Deployment Guide (Vercel)

1. Push code to your GitHub/GitLab repository.
2. In [Vercel Dashboard](https://vercel.com), import the repository.
3. Configure Root Directory to `simora-phase1/simora` (or root if repository is flattened).
4. Add Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `NEXT_PUBLIC_SITE_URL`
5. Deploy.

---

## 6. Supabase Backup Strategy

1. **Point-in-Time Recovery (PITR)**:
   - For production, enable PITR in Supabase Dashboard (**Project Settings -> Backups**) for point-in-time rollbacks up to 7 days.
2. **Scheduled Automated Backups**:
   - Supabase Pro automatically takes daily backups.
3. **Manual / CLI Backup**:
   ```bash
   supabase db dump -f simora_backup_$(date +%Y%m%d).sql --data-only
   ```

---

## 7. External Integrations & Credentials Required

The platform is fully functional with native Egyptian payment flows (Cash on Delivery, InstaPay screenshot verification, Vodafone Cash). For future third-party integrations, configure the following via Admin Settings or API keys:

1. **InstaPay Details**: Configure in `/admin/settings` (IPA handle, Account Name, Payment Instructions).
2. **Vodafone Cash Details**: Configure in `/admin/settings` (Wallet Mobile Number, Account Name).
3. **Card Payment Gateway (Paymob / Fawry / Stripe)**:
   - Prepared adapter interface located in `lib/payments/`. Disabled in settings with "not integrated" badge until live credentials and webhooks are provided.
4. **Courier API (Bosta / Aramex / Mylerz)**:
   - Tracking numbers and delivery companies can be assigned manually per order in `/admin/orders/[id]`. Direct automated API dispatch can be hooked into the order shipment transition.
