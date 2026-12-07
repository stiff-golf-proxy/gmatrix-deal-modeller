# G Matrix Deal Modeller

G Matrix's internal deal-structuring and business management system. Sales and management staff use it to:

- model any opportunity as a **Sale**, a **Rental / Service** deal or a **Custom** schedule
- compare margin, NPV, IRR, payback and peak cash need, including how the hardware is funded
- build a deal from a worksheet: sizing counts (cylinders, sites, vehicles) that drive quantities, dollar costs with FX and landed factor, prices from a target margin, once-off and recurring services, payment milestones and an all-in subscription — with an internal cost & margin sheet, volume bands and exchange-rate risk
- produce branded customer proposals
- push approved deals into G Matrix's DraftSmith tenant to generate the contract

**Status:** all build steps (1–12) are complete. DraftSmith runs on its mock until the live API is confirmed, and the AI Advisor needs `ANTHROPIC_API_KEY`. Staging and production run on Railway and deploy from `main`. Day-to-day operations — environments, scheduled jobs, backups, restore and rollback — are in [`docs/operations.md`](docs/operations.md).

## Stack

| | |
|---|---|
| App | Next.js 15 (App Router, TypeScript), Tailwind CSS v4 |
| Data | PostgreSQL + Prisma 6 |
| Auth | Auth.js v5: email + password, Argon2id, invite-only, optional TOTP 2FA |
| Engine | `lib/engine`: pure TypeScript, no UI or DB imports, Vitest-tested |
| Files | S3-compatible Railway Bucket, served only through signed short-lived URLs |
| Hosting | Railway, auto-deployed from GitHub |

## Project layout

```
app/(auth)/            login, forgot / reset password, accept invite (public)
app/(app)/             everything behind the login: sidebar shell, pages, Settings
app/actions/           server actions (the UI and, later, the AI Advisor share these)
app/api/health         Railway health check (DB ping)
app/api/webhooks/      DraftSmith webhook (public, signature-verified)
lib/engine/            calculation engine + tests  ← see docs/engine-assumptions.md
lib/auth/              passwords, TOTP, tokens, role permissions
lib/integrations/draftsmith/   interface, mock client, webhook signatures
prisma/                schema, migrations, seed
components/ui/         design-system components (tokens in app/globals.css)
docs/                  engine assumptions, design spec
```

## Opportunity models

Deals whose shape is bigger than one quote can carry an **opportunity model**: streams on a rollout timeline, with gates, cases, sensitivity and an assumption register, all charted. The four GMatrix opportunities load with `npx tsx scripts/import-programmes.ts`. See [`docs/programme-model.md`](docs/programme-model.md).

## Local setup

Requires Node 22 and PostgreSQL 16.

```bash
cp .env.example .env          # then fill AUTH_SECRET and ENCRYPTION_KEY (see comments)
npm install
npx prisma migrate dev        # create the schema
npm run admin:create -- --email you@company.co.za --name "Your Name"   # prints an invite link
npm run db:seed               # sample products, customers, agreement library, 2 example deals
npm run dev
```

Open the printed invite link and set a password. Without `EMAIL_PROVIDER`, emails such as invites and reset links are printed to the server log.

```bash
npm test            # engine, auth, integration unit tests
npm run typecheck
npm run lint
```

## Security model

- Every page, API route and file sits behind a login. The only exceptions are the login, reset and invite pages, `/api/health`, and the signature-verified DraftSmith webhook.
- There is no public sign-up. An Admin invites people from **Settings → Users & Roles**. The invite link is valid for 7 days and works once.
- Passwords are hashed with Argon2id (OWASP parameters) and must be at least 12 characters. They are checked against a list of common passwords, and against Have I Been Pwned when `PASSWORD_BREACH_CHECK=hibp` (k-anonymity). Passwords are never logged or emailed.
- Reset links are single-use and expire after 30 minutes. A reset signs out every other session.
- Five failed sign-ins lock the account for 15 minutes. A per-IP rate limit sits in front of that. Every attempt is written to the audit log.
- Sessions use HTTP-only, Secure, SameSite cookies. The inactivity timeout is set by Admin in **Settings → Security** (default 8 hours, up to 24) and every session ends after 7 days regardless. Every server request re-validates the user, so deactivation, role changes and **Sign out of all devices** take effect immediately.
- Optional TOTP 2FA is available. An Admin can make it mandatory for Admin and Management in **Settings → Security**; it is then enforced on every page, server action and API route, not just the navigation. Wrong or replayed codes count towards the lockout. TOTP seeds are encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).
- Approvals cover one version: changing an approved deal (by hand, by the advisor or from a document) withdraws the approval, and DraftSmith only receives a version with an approval on record. Nobody approves a deal they own, submitted or edited.
- Security headers include a Content-Security-Policy (no third-party origins), HSTS and `frame-ancestors 'none'`.
- Scheduled jobs call `/api/cron` with `CRON_SECRET`; the mock DraftSmith (fake contracts, *Simulate signed*) is refused outside development unless `DRAFTSMITH_ALLOW_MOCK=true` (staging only).

## Deploying to Railway (first time)

1. **Connect the repo.** In Railway, create a new project with *Deploy from GitHub repo* and pick this repository. `railway.json` sets:
   - the build command
   - the start command
   - the pre-deploy command `prisma migrate deploy`
   - the health check `/api/health`
2. **Create environments.** Rename the default environment to `production` and add a `staging` environment. Enable **PR environments** so each pull request gets a preview. Production deploys only from `main`.
3. **Add services** in each environment:
   - **PostgreSQL**
   - **Bucket**
   - a **cron** Railway Function that calls `/api/cron` daily (see `docs/operations.md`)
4. **Set variables** on the web service, following `.env.example`. Use references for the database and bucket:
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}`
   - `APP_URL=https://${{RAILWAY_PUBLIC_DOMAIN}}`
   - bucket credentials from the Bucket service
   - `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `EMAIL_PROVIDER`, `EMAIL_API_KEY` and `EMAIL_FROM`
5. **Deploy.** The pre-deploy step runs `prisma migrate deploy && npm run bootstrap`. To create the first Admin, set `ADMIN_EMAIL` and `ADMIN_NAME` on the web service before the first deploy. Bootstrap then creates the Admin while no users exist yet, and prints a single-use invite link in the deploy log. On staging, set `SEED_SAMPLE_DATA=true` to load the sample catalogue and example deals. On production, `SEED_CATALOGUE=true` loads only the sample catalogue, agreement library and selection rules (edit them to your real prices); remove it after go-live.

   > Railway doesn't apply `railway.json` to services created through its API. If the pre-deploy command or health check is missing, set them on the service. Use **Settings → Deploy**, or the Railway MCP `update-service` tool.
6. **Production backups.** On the production Postgres service, open *Backups* and enable scheduled backups.

### Rolling back and restoring

See [`docs/operations.md`](docs/operations.md) — rollback (tested), backups and the restore procedure.

## CI

On every pull request and every push to `main`, GitHub Actions runs:

- lint
- type-check
- unit tests (engine, auth, integrations, advisor guardrails, jobs)
- `prisma migrate deploy` against a fresh Postgres
- the seed
- a production build

Protect `main` in GitHub (**Settings → Branches**) so a failing check blocks the merge.
