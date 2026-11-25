# SIMORA — Agent Execution Rules & Working Directory

## 1. Primary Working Directory
- **APPLICATION ROOT**: `C:\Simora\simora-phase1\simora`
- All Next.js commands (`npm run dev`, `npm test`, `npx tsc`, `npx eslint`, `npm run build`, `npm install`) MUST always be executed inside:
  ```powershell
  Set-Location C:\Simora\simora-phase1\simora
  ```
- All source code, components, pages, APIs, and styles are located under:
  `C:\Simora\simora-phase1\simora\`
- Never run npm or package commands in the parent directory `C:\Simora\`.

## 2. Environment & Config
- Environment file: `C:\Simora\simora-phase1\simora\.env.local`
- Configuration: `next.config.mjs` (always `.mjs`, not `.ts`)
- Edge Proxy: `proxy.ts` (Next.js 16 convention) with `middleware.ts` re-export shim.
