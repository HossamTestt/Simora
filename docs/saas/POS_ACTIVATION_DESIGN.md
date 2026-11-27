# SIMORA — UNIVERSAL POS ARCHITECTURE & ACTIVATION DESIGN

> **Document Status**: Conceptual Architecture & Activation Specification  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. The Universal POS Principle

In the single-tenant baseline, the POS build was customized via `scripts/build-brand.mjs` which injected shop-specific assets (`brand.json`) and assumed a static environment.

In the **Commercial SaaS Target**, there is **ONE universal installer (`SIMORA POS-Setup-x.x.x.exe`)** downloaded by all customers.
- The installer binary contains **NO tenant IDs, NO store names, and NO pre-configured devices**.
- The installer contains only the production Supabase URL and public Anonymous API Key.
- Shop identity, branding (logo, receipt headers, currency), device ID, and cashier staff are **hydrated dynamically during device activation**.

---

## 2. Target Customer Activation Experience

```mermaid
sequenceDiagram
  autonumber
  actor Admin as Shop Owner / GM
  actor Cashier as Store Cashier
  participant Setup as Universal POS.exe
  participant LocalDB as Local Dexie (IndexedDB)
  participant Server as Central Supabase (RPC)

  Admin->>Setup: Installs POS.exe & Launches First Time
  Setup->>LocalDB: Check metadata for 'tenant_activation'
  LocalDB-->>Setup: Not Activated (Activation Screen Shown)
  Admin->>Setup: Inputs 16-character Activation Code (e.g. SIMORA-7F2A-99B1-K34X)
  Setup->>Server: RPC: activate_pos_device(code, hardware_fingerprint, friendly_name)
  Server->>Server: Validate Code in `licenses` table, Check Tenant Active
  Server-->>Setup: Returns JWT / ActivationToken, Tenant Metadata, & Assigned Device ID
  Setup->>LocalDB: Persist Tenant ID, Brand Settings, Device ID in secure storage
  Setup->>Server: RPC: pos_catalog_snapshot(tenant_id)
  Server-->>Setup: Returns Tenant's Catalog, Settings, & Staff PIN Hashes
  Setup->>LocalDB: Populate catalog_products, catalog_variants, cashier_sessions
  Setup-->>Cashier: Transitions to Clean Cashier PIN Login Screen
```

---

## 3. Detailed Activation Step Breakdown

### Step 1: First-Run Detection
Upon application boot (`apps/pos/src/App.tsx`), before rendering `LoginScreen`:
- Inspect local Dexie metadata: `db.metadata.get('activation_state')`.
- If missing or unverified, render `DeviceActivationScreen` instead of `LoginScreen`.

### Step 2: Device Activation Request
The user enters:
- **Activation Code**: Provided to the shop owner from their web dashboard (e.g. `SIMORA-A81F-772C-D901`).
- **Terminal Friendly Name**: e.g. "Main Cashier Register 1", "Downstairs Counter".
- **POS Hardware Fingerprint**: Deterministic hardware hash generated via Electron node integration (CPU ID + Machine GUID + MAC address) stored in Electron safeStorage.

### Step 3: Server-Side Validation (`activate_pos_device` RPC)
The server executes an atomic security definer function:
1. Locates code in `licenses` where `activation_code = p_code`.
2. Verifies license status is `unpaired` (or matches previous fingerprint for re-installation).
3. Verifies that the associated `tenant` is in `active` status and subscription is not expired.
4. Checks `tenant_subscriptions.device_limit`: rejects activation if total active devices exceed the plan quota.
5. Updates license: sets `device_id`, `status = 'active'`, `activated_at = now()`.
6. Creates or registers device in `devices` with `tenant_id`.
7. Issues a long-lived **Device Token** or signed token payload containing `(tenant_id, device_id, license_id)`.

### Step 4: Local Storage Partitioning
Once activated, local Dexie IndexedDB stores:
```json
{
  "key": "activation_state",
  "value": {
    "tenant_id": "e0000000-0000-4000-8000-000000000001",
    "tenant_slug": "al-basha-fashion",
    "tenant_name": "Al Basha Menswear",
    "device_id": "POS-01",
    "device_prefix": "AB1",
    "license_key": "SIMORA-A81F-772C-D901",
    "token": "signed.jwt.token",
    "activated_at": "2026-11-27T15:30:00Z"
  }
}
```

### Step 5: Initial Dynamic Ingestion
1. Trigger `syncCatalog(forceFull = true)`.
2. Pass `tenant_id` and `device_token` to `pos_catalog_snapshot`.
3. Ingest products, prices, barcode mappings, brand settings (receipt header, return policy), and `pos_staff` PIN hashes.
4. Terminal is fully operational, capable of operating 100% offline.

---

## 4. Tenant Deactivation & Shop Switching Protection

### Scenario A: Tenant Reassignment / Factory Reset
What happens if a hardware terminal is sold or reassigned to a different shop?
- The POS settings must provide an Owner-gated "Unlink Terminal / Reset POS" function.
- Unlinking requires:
  1. Complete flush of all pending offline outbox records (`getPendingCount() === 0`).
  2. Owner PIN verification.
  3. Complete purge of Dexie database (`await db.delete()`) and `localStorage`.
  4. Server RPC call `deactivate_pos_device()`.

### Scenario B: Remote Suspension by Platform Admin
What happens if the platform administrator suspends a tenant or revokes a license?
- During the next periodic catalog sync or outbox sync, the server RPC checks tenant status.
- If tenant is `suspended` or license is `revoked`:
  - RPC returns structured error: `{ status: "tenant_suspended", code: 403 }`.
  - POS triggers terminal lock state: displays "Terminal Suspended — Please contact shop administration".
  - Offline transactions are paused until status is resolved.

---

## 5. Offline Resiliency Architecture

1. **Local Authentication**: Cashier authentication is performed 100% locally against `db.cashier_sessions` using salted SHA-256 hashes. No internet connection is needed to open shifts or ring up sales.
2. **Crash-Safe Cart**: Cart state is persisted to Dexie so terminal power cuts do not lose active orders.
3. **Receipt Sequences**: Sequential receipt numbers are generated locally using the device prefix (`P1-00001`, `P1-00002`) stored in Dexie metadata, eliminating server roundtrips during checkout.
