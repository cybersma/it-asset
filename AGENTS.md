# CyberSMA IT Asset Management — Engineering Rules (`AGENTS.md`)

This is the **single, canonical PUBLIC repository** (`cybersma/it-asset`, default branch `main`).
One codebase and one branch serve **all 3 deployment modes**:

| Mode | Entry Point | Database Adapter | Auth / Storage | Deployment |
| --- | --- | --- | --- | --- |
| **CyberSMA Hosted** | `worker.ts` | `D1SqlDatabase` (Cloudflare D1) | `AUTH_MODE=sso`, `STORAGE_MODE=d1` | `npm run build:web && npx wrangler deploy` |
| **CyberSMA BYOC** | `worker.ts` | `D1SqlDatabase` (shared `cybersma-byoc-<slug>`) | `AUTH_MODE=sso`, `BYOC_MODE=true`, `BYOC_WORKSPACE_ID=<wsId>` | `cybersma-platform` `byoc-deploy-runner.mjs` (`npm ci && npm run build:web`) |
| **Local / On-Premise Docker** | `server/local-worker.ts` → `dist/local-worker.mjs` | `LocalSqliteDatabase` (`better-sqlite3`) | `AUTH_MODE=local`, `STORAGE_MODE=sqlite` | `docker compose up -d --build` / GHCR (`ghcr.io/cybersma/it-asset`) |

## 1. Single-Repo, Single-Branch Rule
- **NEVER** create separate `local` or `cloudflare-saas` branches, and **NEVER** split into a second repo.
- **NEVER** re-introduce a separate Express/PostgreSQL `server.ts` backend.
- Every feature, bug fix, and schema change lands on `main` and MUST remain compatible with all 3 deployment modes.

## 2. Single-Backend & Adapter Architecture
- All API routes and business logic live in `server/runtime/portable-app.ts` and `server/runtime/*-repository.ts`, talking exclusively to the `SqlDatabase` interface (`server/runtime/sql-database.ts`).
- Keep Cloudflare Workers specifics isolated in `worker.ts` and `server/runtime/d1-database.ts`.
- Keep Node.js / local SQLite runtime plumbing isolated in `server/local-worker.ts`, `server/runtime/sqlite-database.ts`, and `server/runtime/local-sqlite-migrations.ts`.
- If PostgreSQL support is ever added in the future, implement it as a new `SqlDatabase` adapter — never duplicate API routes.

## 3. Database & Migrations (`migrations/*.sql`)
- Every migration file MUST be valid SQLite compatible with **both** Cloudflare D1 and `better-sqlite3` (auto-applied on boot via `applyLocalSqliteMigrations` and recorded in `it_asset_local_migrations`).
- Migrations are **strictly forward-only** and **idempotent** (`CREATE TABLE IF NOT EXISTS`, etc.). Never modify an already-applied migration; add a new numbered `00XX_*.sql`.
- Always scope tenant data by `workspace_id`.
- In **BYOC mode**, `it-asset` shares a single D1 database (`cybersma-byoc-<slug>`) with `autos`, `desk`, `docs`, and `pulse`. Never collide with or drop `autos_*`, `desk_*`, `docs_*`, `pulse_*`, or platform tables.

## 4. Per-Customer Customization & PUBLIC Repo Security
- `cybersma/it-asset` is **PUBLIC**. Legacy private history is archived read-only at `cybersma/it-asset-legacy-archive` (PRIVATE, archived).
- **NEVER commit** `.env`, API tokens, encryption keys, `data/`, `*.sqlite*`, SQL dumps, employee spreadsheets (`.xlsx`/`.csv`), mailing lists, or real customer/company names, addresses, emails, or domains.
- Use neutral placeholders (`CORP`, `SUB`, `example.com`) in code, docs, and tests.
- **NEVER hardcode customer branding or org defaults in source code.** Store per-customer customization in the `system_settings` DB table (e.g., `handover_company_name`, `handover_company_address` via `SystemSettingsProvider.tsx`, `SettingsView.tsx`, `HandoverDocModal.tsx`) or runtime env vars documented in `.env.example`.
- Keep `.github/workflows/` secret-free (`ci.yml`, `docker-publish.yml`). Never add backup workflows that upload artifacts on this public repository.

## 5. Platform, Auth, Quota & UI Contracts
- **Dual `AUTH_MODE`**: Keep both `AUTH_MODE=sso` (Hosted/BYOC) and `AUTH_MODE=local` (Docker/on-premise) working in `server/runtime/authentication-service.ts`.
- **BYOC isolation**: Keep `BYOC_WORKSPACE_ID` checks intact on SSO and `/api/integrations/portal/{lifecycle,snapshot,destroy,restore}`.
- **Workspace limits contract**: Keep `unlimitedSaasLimits` compliant with CyberSMA's workspace-wide limits standard (`GET /api/internal/usage/status` and `server/runtime/workspace-quota.ts` Safety Caps).
- **i18n parity**: Keep Vietnamese and English keys in sync in `src/components/LanguageProvider.tsx` (`npm run check:i18n`).
- **UI standards**: Use Google Fonts `Inter` with max `font-weight: 700` (never `800`/`900`) so Vietnamese diacritics render cleanly; never use native `window.alert`, `window.confirm`, or `window.prompt`.

## 6. Build, Verification & Deploy Commands
Run all four checks before pushing:
```bash
npm run check:i18n
npm run build
npm run build:local
npm run test:portable
```

- **Local smoke test (SQLite)**: `npm run dev:sqlite:smoke` (do **NOT** use `npm run dev`, which still references removed `server.ts`).
- **Docker / On-Premise**: Build locally with `docker compose up -d --build`. Images are published to `ghcr.io/cybersma/it-asset` by `.github/workflows/docker-publish.yml` on `v*` tag pushes or manual `workflow_dispatch`.
- **CRITICAL Cloudflare Deploy Pitfall**: `npm run build:local` outputs `dist/local-worker.mjs` inside `dist/`. Always run `npm run build:web && npx wrangler deploy` (`vite build` cleans `dist/` first) so `dist/local-worker.mjs` is never uploaded as a public static Cloudflare asset.
