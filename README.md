# CyberSMA IT Asset Management (Cloudflare Workers + D1)

Open-source, multi-workspace **IT Asset Management** SaaS running natively on **Cloudflare Workers + D1**, ready for both CyberSMA Hosted and **BYOC (Bring Your Own Cloudflare)** deployments.

## Features

- Complete IT inventory: Laptops, Desktop PCs, Monitors, Desk Phones, Network Devices, Software Licenses, Vendors & Encrypted Credentials.
- Organization hierarchy: Company → Site → Department, employees, Seat Maps & Mailing Lists.
- IT Tickets with audit trail, archiving, device locks & handover notes.
- Excel Hub: template download, validated bulk import/export (`.xlsx`).
- Multi-workspace tenant isolation (`workspace_id`), CyberSMA SSO & RBAC.
- Workspace JSON backup/restore, Portal lifecycle & BYOC (`BYOC_WORKSPACE_ID`) support.

## Quick Start

```bash
npm ci
npm run lint
npm run build:web
npm run test:portable
```

## Deploy to Cloudflare (BYOC / Self-hosted)

1. Create a D1 database and update `database_id` in `wrangler.jsonc`.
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

## License

MIT License — see [LICENSE](./LICENSE).
