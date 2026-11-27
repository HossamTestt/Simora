# SIMORA — CURRENT APPLICATION ARCHITECTURE AUDIT

> **Document Status**: Complete Baseline Technical Audit  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Executive System Overview

The Simora platform currently operates as a **single-tenant unified commerce platform** split across two main codebases:
1. **Next.js Web Application (`simora-phase1/simora`)**: Houses the Web Admin Dashboard, Storefront (e-commerce), and Server Actions / API routes.
2. **Desktop POS Application (`apps/pos`)**: Electron + React/Vite progressive offline-first cashier terminal communicating directly with Supabase via PostgREST and RPCs.

Both applications share a single backend managed Supabase project (PostgreSQL 15+ with Auth, Storage, and Realtime).

---

## 2. Codebase & Component Inventory

### A. Next.js Admin & Backend (`simora-phase1/simora`)
- **Framework**: Next.js `16.4.5` (App Router convention, React `19.3.0`, React DOM `19.3.0`, Tailwind CSS `4.0`, TypeScript `5.0`).
- **Core Responsibilities**:
  - Web Admin Dashboard (`/admin/(authenticated)/*`): Product catalog management, inventory ledger, discrepancy tracking, sales/orders review, thermal label printing, cashier device management, web and POS staff management, and system settings.
  - Storefront (`app/(storefront)/*`): Public e-commerce website (per project scope, this will remain frozen / out of scope for the current SaaS POS + Dashboard phase).
  - API Routes (`app/api/*`): Data export endpoints (CSV/Excel for catalog, stock, and orders), image upload handlers, abandoned cart tracking, order placement hooks.
  - Edge Middleware / Proxy (`proxy.ts` / `middleware.ts`): Session refreshes and routing guards.
- **Supabase Integration**:
  - Server components & actions: `@supabase/ssr` (`0.12.7`) in `lib/supabase/server.ts` utilizing HTTP cookies.
  - Privileged backend operations: `lib/db.ts` exposes `dbAdmin()` via `SUPABASE_SERVICE_ROLE_KEY` (strictly server-side).

### B. POS Desktop Application (`apps/pos`)
- **Framework & Host**: Electron `45.5.0` packaging a Vite `6.3.5` + React `19.0.0` SPA.
- **Packaging**: `electron-builder` (`26.18.0`) targeting Windows NSIS (`SIMORA POS-Setup-0.1.0.exe`).
- **State & Local Storage**:
  - **Dexie.js** (`4.0.10`): Client-side IndexedDB wrapper storing local catalog snapshots, completed offline sales, return receipts, cash movements, cashier sessions, and the offline outbox.
  - **Zustand** (`5.0.5`): Runtime memory state for `cartStore` and `sessionStore`.
- **Core Responsibilities**:
  - High-speed retail checkout with split-payment options (Cash, Card, InstaPay, Vodafone Cash).
  - Hardware barcode scanner buffer (HID USB keyboard emulation).
  - Thermal receipt printing (80mm/58mm via browser print styling).
  - Manager PIN overrides for discounts > 10% and returns.
  - Cashier shift management (Opening cash, Cash count, Handover audit, Z-Report).
  - Bi-directional offline synchronization with idempotent conflict handling.

---

## 3. Data Flow Architecture

### Current End-to-End Flow Diagram
```
+-------------------------------------------------------------------------+
|                              SUPABASE                                   |
|   PostgreSQL 15 + PostgREST + Auth + Row Level Security (RLS)           |
+-------------------+---------------------------------+-------------------+
                    ^                                 ^
                    | (RPCs: pos_sync,                | (SSR Server Actions,
                    |  pos_catalog_snapshot)          |  Cookies, PostgREST)
                    v                                 v
+-----------------------------------+   +---------------------------------+
|          DESKTOP POS              |   |       ADMIN DASHBOARD           |
| (Electron + React 19 + Dexie.js)  |   |    (Next.js 16 + Server Actions)|
|                                   |   |                                 |
| - Local IndexedDB Outbox          |   | - Catalog Management            |
| - Hardware Scanner & Thermal Print|   | - Shift Audit & Cash Log        |
| - Offline Shift Handover          |   | - Staff Permissions & Devices   |
+-----------------------------------+   +---------------------------------+
```

### Flow 1: Catalog Ingestion (Supabase -> POS)
1. POS triggers `syncCatalog()` in `apps/pos/src/lib/sync/catalogSync.ts`.
2. Verifies Supabase session using `supabase.auth.getSession()`.
3. Calls PostgreSQL RPC `pos_catalog_snapshot(p_since)`.
4. RPC evaluates `is_staff()` and returns aggregated JSON containing `products`, `variants`, `settings`, `staff`, and `devices`.
5. POS updates Dexie tables (`catalog_products`, `catalog_variants`, `cashier_sessions`, and `metadata`).
6. Unsynced local stock adjustments (from offline sales) are preserved so inventory counts remain consistent locally.

### Flow 2: Offline Sale & Sync Execution (POS -> Supabase)
1. Cashier completes sale on POS.
2. `recordSaleOffline()` in `apps/pos/src/lib/sync/outbox.ts`:
   - Generates client-side UUIDs for `saleId`, `sale_items`, `stock_movements`, and payment rows.
   - Generates local sequential receipt number (`P1-00001`).
   - Atomic Dexie transaction writes to local `sales`, `sale_items`, `sale_payments`, `stock_movements`, and queues a payload in `outbox`.
   - Decrements local stock in `catalog_variants`.
3. Background engine (`syncEngine.ts`) polls or responds to online event.
4. Reads queued items from `db.outbox` and sends batch to `pos_sync(p_batch)` RPC.
5. `pos_sync` executes server-side:
   - Validates `is_staff()`.
   - Resolves actor UUID against `auth.users`.
   - Ensures device entry in `devices` table.
   - Inserts into `sales`, `sale_items`, `sale_payments`, and `stock_movements` with `ON CONFLICT DO NOTHING`.
   - Records price discrepancies in `sales.anomalies`.
6. POS receives batch response; marks items synced and purges from Dexie `outbox`.

### Flow 3: Dashboard Management (Supabase <-> Admin)
1. Admin logs into `/admin/login` via Supabase Auth email/password.
2. Next.js Edge proxy and `requireStaff()` validate `staff_profiles` row.
3. Dashboard Server Actions execute queries via `@supabase/ssr` with RLS context or `dbAdmin()` service-role client.
4. Inventory, devices, shifts, and staff changes update Supabase tables directly, becoming available for the next POS sync.

---

## 4. Technology Stack Verification

| Tier | Component | Technology / Library | Version | Verification Source |
|---|---|---|---|---|
| Frontend (Web) | Admin Framework | Next.js App Router | `16.4.5` | `simora-phase1/simora/package.json:14` |
| Frontend (Web) | UI Library | React / React DOM | `19.3.0` | `simora-phase1/simora/package.json:15-16` |
| Frontend (Web) | Styling | Tailwind CSS | `4.0.0` | `simora-phase1/simora/package.json:28` |
| Desktop POS | Shell | Electron | `45.5.0` | `apps/pos/package.json:22` |
| Desktop POS | Bundler | Vite | `6.3.5` | `apps/pos/package.json:25` |
| Desktop POS | Local Storage | Dexie.js (IndexedDB) | `4.0.10` | `apps/pos/package.json:15` |
| Desktop POS | Packaging | electron-builder | `26.18.0` | `apps/pos/package.json:23` |
| Backend | BaaS | Supabase (PostgreSQL) | Managed | `ALL_REMAINING_MIGRATIONS.sql` |
| Backend | Client SDK | `@supabase/supabase-js` | `2.119.0` | `apps/pos/package.json:14` |
| Backend | SSR Auth | `@supabase/ssr` | `0.12.7` | `simora-phase1/simora/package.json:13` |

---

## 5. Deployment & Build Pipelines

1. **POS Windows Installer**:
   - Built via script `apps/pos/scripts/build-brand.mjs`.
   - Compiles Vite bundle (`tsc && vite build`) -> packaging via `electron-builder`.
   - Output: `apps/pos/release/SIMORA POS-Setup-0.1.0.exe` (~124MB NSIS installer).
   - Branding assets (`brand.json`) copied during build.
2. **Dashboard Deployment**:
   - Next.js production build (`next build`).
   - Requires environment variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.

---

## 6. External Integrations & Services
- **Supabase Auth**: Email/password authentication for administrative staff (`auth.users`).
- **Supabase Storage**: Public and authenticated buckets for product catalog imagery (`storage.objects`).
- **Thermal Printing Hardware**: OS printer spooler integration via window print dialogs formatted for 80mm and 58mm ESC/POS thermal paper.
- **Barcode Scanners**: Hardware HID USB keyboard emulation listening to keyboard input timing buffers (< 80ms keystroke delta).
