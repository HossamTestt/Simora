# SIMORA — LICENSING & SUBSCRIPTION LIFECYCLE DESIGN

> **Document Status**: Conceptual Specification & Policy Design  
> **Target Scope**: Multi-Tenant SaaS Transformation (POS + Dashboard ONLY)  
> **Audit Date**: 2026-11-27  
> **Workspace**: `C:\Simora`

---

## 1. Commercial SaaS Business Model Overview

Simora is commercialized as a **B2B SaaS Retail OS** providing:
- Web Admin Dashboard (inventory, multi-branch overview, analytics, staff permissions).
- Universal Windows POS Terminals (per-seat / per-device pricing).

### Pricing Tiers & Device Quotas
| Plan Tier | Monthly Price (EGP) | Included POS Devices | Maximum Branches | Advanced Analytics | Offline Grace Period |
|---|---|---|---|---|---|
| **Starter** | 1,200 | 1 Device | 1 Branch | Standard | 14 Days |
| **Growth** | 2,500 | 3 Devices | 2 Branches | Advanced (Size-curve, Dead stock) | 14 Days |
| **Enterprise** | Custom | Unlimited | Multi-branch | Custom integrations, Dedicated audit | 30 Days |

---

## 2. Subscription Lifecycle States

```mermaid
stateDiagram-v2
  [*] --> Trialing: Signup / Onboarding
  Trialing --> Active: Paid Subscription Activated
  Trialing --> Expired: 14-Day Trial Ends Without Payment
  Active --> PastDue: Invoice Payment Failed / Grace Period
  PastDue --> Active: Payment Recovered
  PastDue --> Suspended: Grace Period Exceeded (e.g. 7 days)
  Suspended --> Active: Account Reinstated
  Suspended --> Cancelled: Final Account Termination
```

### Lifecycle State Policies

#### 1. `trialing` (Free 14-Day Full Access)
- Default state when a new shop is provisioned.
- Full access to Web Dashboard and up to 2 POS terminals.
- Automatic expiration timestamp (`trial_ends_at = now() + interval '14 days'`).

#### 2. `active` (Fully Licensed)
- Recurring subscription in good standing.
- Web Dashboard accessible.
- POS terminals sync catalogs and flush offline sales without hindrance.

#### 3. `past_due` (Payment Failed / Billing Grace Period)
- Payment failed, but business operations must not stop immediately at the cash register.
- **POS Behavior**: Operates normally with non-intrusive banner on Dashboard: "Billing payment failed — Please update payment method within 7 days".

#### 4. `suspended` (Terminal Deactivation / Read-Only)
- Grace period exceeded without payment, or manually suspended by Super Admin for policy violation.
- **Dashboard Behavior**: Read-only mode. Staff can view past sales and export reports, but cannot add products or update inventory.
- **POS Behavior**:
  - Offline sales already recorded remain stored locally.
  - New checkouts are locked: POS displays "Subscription Suspended — Contact Store Management".

#### 5. `cancelled` (Terminated)
- Tenant deactivated. Data archived according to platform retention policy.

---

## 3. Device Entitlement & License Management

### License Record Schema
```sql
create table if not exists licenses (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  activation_code text unique not null,
  device_name text not null,
  hardware_fingerprint text,
  device_id text,
  status text not null default 'unpaired' check (status in ('unpaired', 'active', 'revoked', 'expired')),
  activated_at timestamptz,
  last_validated_at timestamptz,
  created_at timestamptz default now()
);
```

### Quota Enforcement Rules
1. **Device Slot Count**: When an owner requests a new POS activation code in their dashboard:
   - System calculates: `count(*) from licenses where tenant_id = :id and status in ('active', 'unpaired')`.
   - Compares against `tenant_subscriptions.device_limit`.
   - If count >= limit: Blocks generation with error: "Device limit reached for your current plan. Please upgrade to add more cash registers."
2. **Revocation / Transfer**:
   - If a POS tablet/PC breaks down, the shop owner can revoke the existing license from the dashboard.
   - Revocation immediately marks license status as `revoked`.
   - A new activation code can then be issued for the replacement hardware.

---

## 4. Offline Grace Period & Clock Tampering Defenses

### Problem Statement
A retail store may experience prolonged internet outages. The POS terminal must remain functional offline. However, a malicious user must not be able to activate a trial, disconnect the internet permanently, and run the software indefinitely for free.

### The 14-Day Offline Grace Window Design
1. Every successful server sync (`pos_catalog_snapshot` or `pos_sync`) updates local Dexie metadata:
   - `last_online_validation_time = server_time`
   - `offline_grace_deadline = server_time + 14 days`
2. At every checkout or shift open:
   - Compare `now()` against `offline_grace_deadline`.
   - If `now() > offline_grace_deadline`:
     - Terminal enters **Grace Period Expired** mode.
     - Cashier can close active shifts and view past local sales, but new sales cannot be finalized until the device connects to the internet and re-validates license status.

### Defending Against System Clock Rollback
A common attack is setting the Windows PC clock backwards (e.g. from 2027 to 2026) to trick the offline grace timer:
1. **Monotonic Audit Log Checking**:
   - Every local sale, shift event, and stock movement records a client timestamp.
   - When validating time locally, POS checks:
     `current_time >= max(last_recorded_sale_time, last_server_validation_time)`.
   - If the current clock is earlier than the timestamp of a sale completed yesterday, clock tampering is detected.
2. **Clock Tampering Penalty**:
   - Flag terminal in local metadata: `clock_tampered = true`.
   - Lock checkout until an authentic server timestamp is received via NTP or Supabase RPC.
