# Deployment & Environment Matrix — 911 Systems | Simora POS

## 1. Two-Project Vercel Architecture (Recommended)

Deploy the same repository (`HossamTestt/Simora`, Root Directory: `simora-phase1/simora`) as **two separate Vercel projects**:

| Project | Domain Example | `APP_MODE` | Routes Served |
|---|---|---|---|
| **Project 1: Client Dashboard & Store** | `app.911systems.com` / `simora-two.vercel.app` | *(unset / `default`)* | `/admin/*`, `/shop`, `/api/*` (`/platform/*` returns **404**) |
| **Project 2: 911 Systems Super Admin** | `admin.911systems.com` | `platform` | **ONLY** `/platform/*` and `/api/health` (all other routes return **404**) |

---

## 2. Environment Variable Matrix

| Variable | Where It Lives | Who May Read It | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Vercel (Proj 1 & 2) | Server + Browser | Public project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Vercel (Proj 1 & 2) | Server + Browser | Public anon key (enforced by RLS) |
| `SUPABASE_SERVICE_ROLE_KEY` | Vercel (Proj 1 & 2) **Server-Only** | Next.js Server Actions / API only | **NEVER** put in `NEXT_PUBLIC_*` or `apps/pos` |
| `APP_MODE` | Vercel (Proj 2 = `platform`) | `proxy.ts` (Edge/Server) | Isolates Super Admin portal |
| `SUPER_ADMIN_EMAILS` | Vercel (Proj 2) **Temporary Bootstrap** | `lib/auth/super-admin.ts` | Set for first Super Admin login, then remove once row exists in `platform_admins` |
| `VITE_SUPABASE_URL` | `apps/pos/.env` (Build-time) | POS Desktop Renderer | Public project URL |
| `VITE_SUPABASE_ANON_KEY` | `apps/pos/.env` (Build-time) | POS Desktop Renderer | Public anon key |

---

## 3. Supabase Security Settings
1. **Authentication → Providers → Email**: Enable Email provider; **disable public sign-ups** so only Super Admin / Store Owners provision accounts.
2. **Authentication → URL Configuration**:
   - **Site URL**: `https://simora-two.vercel.app`
   - **Redirect URLs**: Add both `https://simora-two.vercel.app/**` and `https://admin.<your-domain>/**`.
3. **Password Policy**: Minimum 8 characters; enable leaked-password protection if on Supabase Pro.
4. **MFA**: Enforce MFA for all `platform_admins` accounts in Supabase Auth.
5. **Migrations**: Apply `simora-phase1/simora/supabase/migrations/` in exact numerical order (`01` through `16`).
