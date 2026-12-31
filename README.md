# CyberSMA IT Asset Management

Open-source **IT Asset Management** SaaS & On-Premise app running from **one single codebase (`main`)** across 3 deployment modes:

| Mode | Runtime & Database | Auth | Update |
|---|---|---|---|
| **CyberSMA Hosted** | Cloudflare Workers + D1 | `AUTH_MODE=sso` | `wrangler deploy` |
| **CyberSMA BYOC** | Customer Cloudflare Workers + D1 | `AUTH_MODE=sso` + `BYOC_WORKSPACE_ID` | Portal 1-click Upgrade / Fleet BYOC |
| **Local / On-Premise** | Node.js / Docker + SQLite (`./data/it-asset.sqlite`) | `AUTH_MODE=local` | `docker compose pull && docker compose up -d` |

## Features

- Complete IT inventory: Laptops, Desktop PCs, Monitors, Desk Phones, Network Devices, Software Licenses, Vendors & Encrypted Credentials.
- Organization hierarchy: Company → Site → Department, employees, Seat Maps & Mailing Lists.
- IT Tickets with audit trail, archiving, device locks & customizable handover notes (configure company name & address in **Settings → System**).
- Excel Hub: template download, validated bulk import/export (`.xlsx`).
- Multi-workspace tenant isolation (`workspace_id`), CyberSMA SSO or built-in local accounts with RBAC.
- Workspace JSON backup/restore & BYOC (`BYOC_WORKSPACE_ID`) isolation.

## Development & Verification

```bash
npm ci
npm run check:i18n
npm run build
npm run build:local
npm run test:portable
```

## Mode 1 & 2: Cloudflare Workers + D1 (Hosted / BYOC)

1. Create a D1 database and set `database_id` in `wrangler.jsonc`.
2. Apply migrations:
   ```bash
   npx wrangler d1 migrations apply it-asset --remote
   ```
3. Configure required Worker secrets (`PORTAL_SERVICE_TOKEN`, `PLATFORM_SSO_START_URL`, `PLATFORM_SSO_VERIFY_URL`, `PLATFORM_SSO_SERVICE_TOKEN`, `PORTABLE_INITIAL_ADMIN_PASSWORD`).
4. Build and deploy:
   ```bash
   npm run build:web
   npx wrangler deploy
   ```

## Mode 3: Local / On-Premise (Docker + SQLite)

No PostgreSQL required — SQLite migrations run automatically on startup.

```bash
cp .env.example .env
# Edit PORTABLE_INITIAL_ADMIN_PASSWORD and optional encryption keys in .env
docker compose up -d
```

Open `http://localhost:3000` and sign in with `admin` (forced password change on first login).
All persistent data lives inside `./data/it-asset.sqlite`.

To upgrade an existing Docker deployment:

```bash
docker compose pull && docker compose up -d
```

Run directly with Node.js (without Docker):

```bash
npm ci
npm run build:web
npm run build:local
npm start
```

## License

MIT License — see [LICENSE](./LICENSE).
