# CyberSMA IT Asset Management — Repository Rules

This is the **single, canonical PUBLIC repository** (`cybersma/it-asset`, default branch `main`) used for both:
- **CyberSMA Hosted** (`it-asset` Worker on `cybersma-platform`)
- **BYOC (Bring Your Own Cloudflare)** deployments (`cybersma-asset-<slug>` on customer Cloudflare accounts)

## Security & Public Repo Rules
- **NEVER commit** `.env`, API tokens, encryption keys, database dumps, employee spreadsheets (`.xlsx`), mailing lists, or real customer/company names, addresses, or domains.
- Use neutral placeholder values (`CORP`, `SUB`, `example.com`) in examples and tests.
- Keep `BYOC_WORKSPACE_ID` isolation intact on SSO and `/api/integrations/portal/{lifecycle,snapshot,destroy,restore}`.
- Keep `unlimitedSaasLimits` contract compliant with CyberSMA's workspace-wide limits standard (`GET /api/internal/usage/status`).

## Verification Before Pushing
```bash
npm run check:i18n
npm run build
npm run test:portable
```
