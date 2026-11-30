# Operations runbook

How the Deal Modeller runs on Railway, and what to do when something goes wrong.

## Environments

| | Staging | Production |
|---|---|---|
| Purpose | Testing every change before it goes live | The live system |
| Deploys | Every push to `main` | Every push to `main` |
| Data | Sample data (`SEED_SAMPLE_DATA=true`) | Real data only |
| Email | `EMAIL_PROVIDER=log` (links printed to the deploy log) | `log` for now; switch to `resend` when wanted |
| DraftSmith | Mock, with *Simulate signed* (`DRAFTSMITH_ALLOW_MOCK=true`) | Mock is refused; sending waits until `DRAFTSMITH_MODE=live` |
| Advisor | Needs `ANTHROPIC_API_KEY` | Needs `ANTHROPIC_API_KEY` |

Each environment has its own web service, Postgres database, bucket and cron function. Nothing is shared between them, and each has its own secrets (`AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `DRAFTSMITH_WEBHOOK_SECRET`).

| | Staging | Production |
|---|---|---|
| Web service | `web`, https://web-staging-fe3f6616.up.railway.app | `web-prod`, https://web-prod-production-3dc84e5e.up.railway.app |
| Database | `Postgres` | `Postgres--mo4` |
| Bucket | `files` | `files-prod` (ams) |
| Cron function | `cron` | `cron-prod` |
| Region | europe-west4 (Amsterdam) | europe-west4 (Amsterdam) |

## Scheduled jobs

The **cron** service is a Railway Function that runs daily at 04:15 UTC (06:15 in South Africa). It calls `POST /api/cron` on the web service with `Authorization: Bearer $CRON_SECRET`, and the web app runs:

- **Reseller reminders.** A document expiring within 60 days, within 30 days, or already expired, and a reseller agreement ending within 90 days (renewal) or already ended. These are emailed to the reseller's account manager, or to the Admins if there is none. Each reminder is sent once.
- **Pipeline digest.** Every Monday, each owner gets a list of their stalled deals, overdue next actions and close dates that have passed.
- **Coverage snapshot.** This month's Overhead Coverage figure is stored in `CoverageSnapshot`.
- **DraftSmith template sync.** Runs only when DraftSmith is live.

Results go to the cron function's logs and to the audit log (`jobs.daily`).

**To run the jobs by hand,** use *Deploy* on the cron function in Railway. Or call the endpoint yourself:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" "https://<app domain>/api/cron?force=1"
```

`force=1` also sends the Monday digest on other days. Reminders already sent are never repeated.

## Backups

**Production Postgres.** Open the Postgres service, go to **Backups**, and turn on a **daily** backup schedule with **weekly** retention. Point-in-time recovery (Postgres, then **Backups**, then **Point-in-Time Recovery**) can restore to any moment in roughly the last 4 weeks. Turn it on once the system holds real deals.

**Bucket (uploaded documents and proposal PDFs).** These files are copies. The source of truth for agreements is DraftSmith. Railway buckets aren't covered by the database backups.

## Restore procedure

1. **Decide what you need.** For a bad edit or a deleted record, use point-in-time recovery to just before the problem. For a lost or corrupted database, use the latest backup.
2. **Pause writes.** In Railway, scale the production **web** service to 0, or tell users to stop.
3. **Restore.** On the Postgres service, open **Backups**. Pick the snapshot (or the timestamp, for point-in-time recovery) and choose **Restore**. Railway restores into the same service.
4. **Redeploy the web service.** The pre-deploy step runs `prisma migrate deploy`. That re-applies any migrations newer than the backup, so the schema matches the code.
5. **Check the app.**
   - `/api/health` returns `{"ok":true}`.
   - Sign in.
   - Check the latest deals and the audit log.
6. **Record it.** Note in the audit trail or the team channel what was restored and why.

## Rolling back a release

Tested on staging on 30 November 2026. The previous release (step 11) was redeployed over a database already migrated by the newer release. It started cleanly ("No pending migrations to apply") and passed its health check. Rolling forward again was also clean.

1. In Railway, open the **web** service, then **Deployments**.
2. Pick the last good deployment and choose **Redeploy**. This reuses that build, so there's no rebuild, and it takes about a minute.
3. Check `/api/health` and sign in.

Migrations are forward-only and additive (new tables and columns with defaults), so an older release runs on a newer database. Never roll the database back to undo a release. If a migration itself is wrong, ship a fix-forward migration. Use a backup restore only for lost data.

The next push to `main` deploys over the rollback. To keep a rollback in place while a fix is prepared, revert the bad commit on `main`.

## Going live (production checklist)

Production went live on 30 November 2026 with these steps:

1. **Create the environment.** In the Railway dashboard, go to **New Environment**, name it `production`, and choose **empty** (don't duplicate staging).
2. **Add the services.** In production, add:
   - the **web** service from this repo (`main`), in `europe-west4`;
   - a **Postgres** database;
   - a **Bucket** named `files` (`ams`);
   - the **cron** function.
3. **Set the web variables.** Use `.env.example` as the reference.
   - Use references for the database and bucket.
   - Set `APP_URL` to the production domain.
   - Generate new `AUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET` and `DRAFTSMITH_WEBHOOK_SECRET`.
   - Set `EMAIL_PROVIDER=resend`, `EMAIL_FROM` and `EMAIL_API_KEY` (from Resend, after verifying the sending domain).
   - Set `ADMIN_EMAIL` and `ADMIN_NAME` for the first Admin.
   - Set `SEED_CATALOGUE=true`.
   - Do **not** set `SEED_SAMPLE_DATA`, `DRAFTSMITH_ALLOW_MOCK`, `ADVISOR_MODE` or `QUOTE_EXTRACTION_MODE`.
4. **Deploy and take the invite.** The deploy log prints a single-use invite link for the first Admin. Open it and set a password.
5. **Set up as the first Admin:**
   - turn on 2FA, and make it mandatory in **Settings → Security**;
   - enter the real overheads and opening annuity book;
   - edit the catalogue to real costs and prices;
   - set real approval limits;
   - invite the team.
6. **Turn on Postgres backups** (see above).
7. **Remove `SEED_CATALOGUE`.** It's harmless if left in place, because seeding never overwrites.
8. **Custom domain, later.** Add it on the web service (Settings → Networking), create the DNS record Railway shows, then update `APP_URL`.
