# Cloudflare Free deployment and cost boundary

The strict profile runs the pilot from Cloudflare alone. No shop server, paid build service, purchased domain, payment subscription, managed queue or private object bucket is required. Node on a developer machine is for verification and deploying code. Production scale, seller entitlements, operational independence and a zero bill cannot be inferred from this design.

## Published limits to verify on the day of deployment

Checked 25 December 2026. Treat all values as changeable. Stop if the live account is on a paid plan or any required service has unknown billing. Use a dedicated authorised Free project with no existing billable resources. Never create extra accounts to evade a cap.

| Service | Published reference | Design decision |
|---|---|---|
| [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) | 100,000 requests daily, 10 ms CPU per invocation | Serve a prebuilt catalogue. Profile each route and split long jobs. CPU is a per-call limit, separate from network wait. |
| [Static Assets](https://developers.cloudflare.com/workers/platform/pricing/) | Direct static requests are free. Worker-first routing invokes code | Serve only reviewed public files under app/. Limit Worker-first handling to /api/*. Check the [routing rules](https://developers.cloudflare.com/workers/static-assets/binding/) before adding a path. |
| [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) | Free daily allowance of 5 million rows read and 100,000 written. Daily limits reset at 00:00 UTC. Index updates affect write counts. | Include every shop and job. Record rows scanned, metadata, index changes, migrations and replays. Full scans and frequent polling can dominate actual orders. Quota exhaustion can stop queries. |
| [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) | 500 MB per Free database, 5 GB combined, 10 databases, 7-day Time Travel | Use a small demo database. Plan separate market databases and test environments only within the account limit. No receipts, bulky images or attachment archives as SQL blobs. |
| [R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [onboarding](https://developers.cloudflare.com/r2/get-started/) | Standard storage has included allowances under a subscription. Excess use can cost money. | R2 is off. Do not silently enable it. Approved static product assets are bundled. Private upload workflows remain blocked unless a suitable protected solution is established. |
| [Spending limits](https://developers.cloudflare.com/workers/platform/spend-management/) | Workers spending controls do not cap all product charges | Keep Free. Disable paid services, automatic upgrades, trials and provider fallbacks. A dashboard alert cannot enforce an exact invoice ceiling. |
| [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) and [D1 locations](https://developers.cloudflare.com/d1/configuration/data-location/) | Cloudflare recommends a production route or custom domain for production Workers. Location hints are preferences. | Use workers.dev for the synthetic pilot only. Require an approved existing domain, transfer/privacy review and measured recovery for real sales. Never promise Indonesia-only or Malaysia-only storage. |

Start with no CI deployment and no paid Actions. Use the existing authorised development session. Do not turn this instruction into an unattended billable Claude schedule. Hardware, existing connectivity, labour, domains, seller fees, carrier charges, packaging, banking, tax and the AI coding subscription are outside the hosting budget.

## Local proof

Use Node 24 and npm. No npm install is needed for the supplied checks. From the top level run the following.

```sh
npm run check
npm run import:demo
npm run budget
npm start
```

Open http://127.0.0.1:4173/ in a browser. The preview uses a disposable in-memory SQLite database with a D1-shaped test interface. Stop it with Ctrl+C. No credentials are required. This does not exercise Cloudflare billing, edge limits, actual seller APIs or a production identity provider.

## Pilot deployment procedure

Use an authorised Cloudflare Free account and a supported, reviewed Wrangler CLI. Record its exact version and pin the build tool before release. Verify [D1 commands](https://developers.cloudflare.com/workers/wrangler/commands/d1/) and [migration behavior](https://developers.cloudflare.com/d1/reference/migrations/). The CLI is intentionally outside the no-dependency local harness. Keep credentials private. Confirm target account, available quota, plan and permission to publish a public synthetic site. Do not accept paid prompts or link a production database.

1. Run the local proof. Discover existing resources before creating any. If the pilot name or database belongs to another project, stop and pick unused names consistently. Use an auth session outside source control.
2. With no Wrangler config yet, run the commands below. Decline offers to modify project files automatically. Reuse an existing database only after verifying ownership and that it contains only this synthetic pilot.

```sh
wrangler --version
wrangler whoami
wrangler d1 list
wrangler d1 create rona-synthetic
```

3. Copy the actual database UUID from the authorised account. Replace the example argument. The helper writes an ignored wrangler.jsonc once. Check the diff and binding before every remote operation.

```sh
node tools/configure.mjs REPLACE_WITH_REAL_PILOT_UUID
wrangler d1 migrations apply rona-synthetic --local
wrangler deploy --dry-run --outdir dist
wrangler dev --local
```

4. Stop the dev process after checking / and /api/demo?market=MY. Confirm the public asset manifest excludes docs, source, migrations, fixtures, secrets, customer information and reports. When public pilot deployment is authorised and the Free checks still pass, perform the first remote migration and deployment.

```sh
wrangler d1 migrations list rona-synthetic --remote
wrangler d1 migrations apply rona-synthetic --remote
wrangler deploy
```

5. Use the URL printed by Wrangler. Confirm TLS, correct market variants, the demo banner and response security headers. GET /api/demo?market=ID returns six synthetic stock entries. MY returns five. An unsupported market returns 400. POST returns 405. Recheck after removing the test binding in an isolated copy. Expect 503 and browse-only UI. Confirm storage and request metrics, redacted logs and zero invoiced usage. The service worker is registered only on HTTPS. Verify installation, reload after changes and offline behaviour.
6. On regression immediately disable the affected pilot route or restore a previously verified compatible Worker and public shell. On first deployment use the dashboard to disable public access if no prior version exists. Stop remote writes before data recovery. Do not destroy the database to undo code. Review cached assets and invalidate stale public versions.

## Capacity worksheet

Run `npm run budget`. [Inputs](../../specs/cloudflare.json) are assumptions in account-wide daily totals, peak single database and total MB, and worst measured invocation CPU milliseconds. The low example uses 12,000 requests, 840,000 rows read, 18,500 rows written, 96 MB largest database, 130 MB total and 5 ms. The heavy example fails at 105,000 writes and 12 ms. The checker forecasts pressure. It has no billing authority and no access to the actual account.

Estimate requests as dynamic browsing + POS + orders + pushes + polls + maintenance. At eight connections, one poll every 15 minutes per connection means 768 polls per day before page fetches and retries. Run only the permitted cadence. Use bounded pagination and an overlap window. Compute write costs from individual order lines, reservations, indexes, audit, payment, inbox and outbox effects. Project retention and data growth before onboarding a new store.

- At 60% review actual consumption, forecast exhaustion, check the last successful sync and request mix.
- At 75% defer background rebuilds and bulk exports. Keep required reconciliation visible.
- At 90% freeze discretionary admissions, start reducing remote offers through approved channels, preserve active order capacity and initiate independent manual comparison.
- At a failed request or exhausted quota assume writes may be unavailable. Remove checkout when confirmation cannot be established. The independent operator uses seller portals to pause listings and stops tills selling shared units. Preserve dated manual references for later reconciliation. A blocked Worker cannot send its own final warning.

A second Cloudflare resource in the same account is not independent protection. Test restoration to an isolated target, document approved loss/time objectives and retain an independently controlled encrypted recovery copy through an authorised custody process before real sales. If this is unavailable at zero budget, keep real data disabled. No always-on firm infrastructure is assumed.
