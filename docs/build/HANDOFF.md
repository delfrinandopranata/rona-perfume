# Handoff

Branch `build/platform` is the integration branch. The kit pilot at the repository root is kept as the regression specimen (`npm run check`). The production platform lives in `platform/`.

## State

- The server covers all 30 modules, with 56 staff addresses and the storefront in Indonesian, Malay and English. Fictional data for both markets is in `platform/tools/seed.ts`.
- Round 107 (pull requests up to 394, 2027-01-02): in the cloud container, because GitHub no longer checks by itself, all 1840 server tests, 853 browser, phone and screen tests and 48 pilot tests pass, and so does the recovery rehearsal. A contrast check in `platform/tests/shop-browser.test.ts` that had failed twice has a likely cause, removed in pull request 70; it prints the colours it read if it fails again. `specs/status.json` names the evidence for each requirement. In round 56 two tests failed at first: a checkbox half under a bar was judged where it lay, and the check for outside hosts did not know the shop's link to Google Maps. Both tests were corrected, and both files passed in full. In round 60 one test failed at first in two sizes: it counted on scents without a tester, and tests before it had opened those testers. The test was corrected, and its file passed in full. In round 62 one test failed at first: January began in Jakarta during the run, and the test downloaded a month without entries. The test was corrected, and its file passed in full. In round 67 one test failed at first, because the test before it had recalled its vial. The test was corrected, and its file passed in full. In round 68 two tests failed at first: visit tests that run side by side took each other's times, and the bookkeeping test chose an empty month on 1 January. Both tests were corrected, and both files passed in full. In round 72 one test failed at first, because it read the number of scents before the list had followed the typing. The test was corrected, and its file passed in full. In round 74 one test failed at first, because it clicked a button that the list above it was still moving. The test was corrected, and its file passed in full. In round 76 one test failed at first, because it read the suggested orders before they had arrived. The test was corrected, and its file passed in full. In round 77 two tests failed at first: the daily check did not know that slow parcels are on the start page now, and a test closed a form before the answer had come. Both tests were corrected, and both files passed in full. Two server tests failed in the full run and passed when their files ran again: sku-retire.test.ts took any approved supplier and now takes one of the brand; the way back to the collection (shop-browser.test.ts) lost its place once, did not do so in 60 repeats, and its cause is not known. One server test failed in the full run and passed when its file ran again: after Try again the shop's perfumes did not come back in time (shop-browser.test.ts). It did not fail in nine repeats, its cause is not known, and the test now says what was asked and shown. One server test failed in the full run: with a lost connection the notice about goods and the one about the order can both offer to try again, and shop-return.test.ts expected one button. The test was corrected and its file passed. Four tests failed in the full run and were corrected: sent-back.test.ts read a cost into a random id, and three work plan tests in notes.test.mjs copied hours to a day on which an earlier test had closed the store, which happens when the tests run on a Saturday. Both files passed in full.
- `specs/status.json` holds the evidence: 86 requirements verified on made-up data, 30 waiting for something real (a licence, an adviser, a device, a seller account), 4 blocked on seller access. Regenerate it with `node platform/tools/evidence.ts <spec-reporter logs>`. The logs of the five check jobs of a merged pull request serve too (`gh api repos/<owner>/<repo>/actions/jobs/<id>/logs`), once the time stamps in front of each line are taken off. The tool notes the checked-out revision, so check out the one that was tested; never edit it by hand to a better state.
- Each blocked or waiting requirement names its reason and next action in that file.
- Nothing in the software is known to be missing for the 34 open requirements. Each waits for a person, a contract, a device or a seller account.
- Next command when one of them arrives: `node platform/tests/days.ts` for a change to stock or money, otherwise the test file of its area, then a pull request.
- Pictures of the shop on every width: `SHOTS=<folder> node --test platform/tests/shop-browser.test.ts`, after a build.
- The staff phone tests take two minutes per language. They are one file each, so run them side by side.

## Standards

[CONTRIBUTING.md](../../CONTRIBUTING.md) names the standards for commits, versions, tools, docs, roadmap, accessibility, policies and conduct. `npm run standards` checks them. When a round is published, set its number and move the "Unreleased" lines of [CHANGELOG.md](../../CHANGELOG.md) under it. `evidence.ts` writes ROADMAP.md together with `specs/status.json`, so commit both.

## Pull requests

The owner asked on 2026-12-28 to skip the checks on GitHub, run the tests in the cloud container and merge every pull request once it is open. So nothing on GitHub starts or merges by itself.

- Before a pull request: merge the latest `build/platform` in, run the tests that the change touches, the typecheck, the build and `npm run platform:gate`. Then open it and merge it at once.
- One pull request at a time. Whoever merges tells the other threads.
- `.github/workflows/checks.yml` still holds the full run (`npm run verify`, the recovery rehearsal and all browser and phone tests), for a start by hand. GitHub offers that only once the file is also on the default branch, `master`, and it is not there today.
- Merging publishes nothing. `npm run platform:deploy` stays a separate step.

## Safari

`.github/workflows/safari.yml` works as an iPhone in Safari's engine, for a start by hand under the same condition. `platform/tests/flows/staff.yaml` opens 39 staff pages and makes one sale. `iphone.yaml` scans a product with the camera, loses the connection in a sale, brings in a price list and saves a file. `offline.yaml` opens Rona without a connection. `shop.yaml` walks the shop as a customer in both countries, from the finder to an order that is cancelled. All are for the owner's own tool open-simulator. By hand, on a machine that has the engine:

    openssl req -x509 -newkey rsa:2048 -nodes -keyout /tmp/tls/key.pem -out /tmp/tls/cert.pem -days 2 -subj /CN=localhost
    npm run platform:build && TLS=/tmp/tls PORT=5443 node platform/tools/dev.ts --dist
    npx -y github:delfrinandopranata/open-simulator#v1 run platform/tests/flows/staff.yaml

Add `--engine chromium` where Safari's engine can't be installed. The sale opens the till, so start the server again before a second run. The engine is not the whole of an iPhone: a real lens, the Home Screen and printing still need a real one.

## Store limits

A role held for one store reads and changes only that store. A command says so in one of three ways: `place` names the store, `c.at(...)` checks it inside, or `wide` asks for a role held for the whole company (`'asker'` lets the second person come from one store). A view uses `wide`, `within` or `scoped`. Two exceptions are deliberate: customers may bring goods back to any store, and a manager of one store may stop all sales in an emergency but not start them again. `tests/acceptance/server/scope.test.ts` and `acts.test.ts` try every read and every action as staff of another store, so a new one without a limit fails there.

The test site gets each round after its merge. Its health address names the revision it runs. `npm run platform:deploy` applies every missing migration. The next free migration number is 0046.

## Conventions

- Run Node 24. TypeScript runs directly, so use erasable syntax and `.ts` import endings.
- Staff change: `POST /api/v1/staff/do/<command>` with JSON input, header `x-rona: 1` and `idempotency-key`. Staff read: `GET /api/v1/staff/<view>`. Commands are registered with `define()`, reads in `platform/server/views.ts`.
- A staff change without an answer: `POST /api/v1/staff/settle` with `{op, key}` says whether it was saved, and closes the key for good when it was not. The screens use it through `platform/web/src/lib/unsure.ts` (`commit`), which `useDo` calls. New screens that send a change call `useDo` or `commit`, not `staff.do`.
- A result of `{ "pending": "ap_…" }` means another person has to run `approval.decide`.
- Refusals are `{ "code": "…", "detail": {} }`. `STEP_UP` asks for a fresh authenticator code at `/api/v1/staff/step-up`.
- Reviewed records use `doc.save` and `doc.move` with the kinds in `platform/server/kinds.ts`.
- Tests open a seeded copy with `open()` from `platform/tests/rig.ts`. `t.do('ID', 'cashier', command, input)` runs as that person.

## Browser

React, Vite, Tailwind and Radix (shadcn/ui style) under `platform/web`. `npm run platform:dev` starts a seeded server on port 5173. `/__dev/login?as=cashier&market=ID` signs in as anyone in the seed. Add `-- --dist` to serve the build under the production security headers.

- Staff area: `src/staff/<area>/routes.ts` exports `routes: Route[]` (see `src/staff/registry.ts`), `src/staff/<area>/lang.ts` exports `words: Pack`. The shell finds both. Each screen is a default export receiving `{ params }`.
- Customer pages: everything under `src/shop/`, mounted from `src/shop/shell.tsx`.
- `src/lib/api.ts`: `useView('orders', { state })` reads, `useDo()` runs a command with its replay key, fresh-code prompt and lasting outcome. `shop.get` and `shop.post` are the customer routes.
- `src/ui/index.tsx`: Button, Input, Select, Field, Check, Badge, State, Notice, Outcome, Ready, Dialog (also a side sheet), Tabs, Table, Page, Section, Facts. `src/ui/form.tsx`: `ShapeForm` draws a form from a server shape, `MoneyInput` handles rupiah and sen.
- `<Records kind="supplier" subject={id} />` from `src/staff/core/Records.tsx` gives a complete list, form, review and history for any record kind.
- Words: `t('key')`. Field labels are `f.<field>`, refusals `err.<CODE>`, option values `v.<field>.<value>`, states `state.<name>`, record kinds `kind.<kind>`.
- The style policy forbids injected style elements and inline style attributes in HTML. Use classes. Do not use Radix Select or Dialog, which inject styles.
- Every command, read and record kind with its input is listed in `docs/platform/CONTRACTS.md`. Regenerate it with `node platform/tools/contracts.ts`.

A staff page sends the staff id it was opened for in `x-rona-staff`, and the server answers `SIGN_IN` when somebody else is signed in by now. The tabs of one browser also tell each other who signed in or out, so a page of another person is covered at once.

## Link previews and search engines

- `platform/server/head.ts` fills the head of shop pages: title, summary, picture, canonical and language links, and product details as JSON-LD. The body stays the static page. Names and summaries come from `platform/web/src/shop/lib/head.ts`, which the browser uses too.
- It reads the same list as the shop, so a hidden product answers 404 like one that never existed. `/sitemap.txt` and `/robots.txt` come from the same file.
- The synthetic site sends `noindex` everywhere, has no site map, and its previews say that everything is an example.
- `first` in that file names the addresses that reach the Worker before the static files. `wrangler.example.jsonc` has to hold the same list and the release gate compares them. Each page opened directly at one of them costs one request. This is not in the table below. Bag, checkout, orders and staff pages stay static.
- The preview pictures in `platform/web/public/assets/share` are drawn by `node platform/tools/share.ts`.
- When Cloudflare refuses a page (429 at the daily limit, or a 5xx), a returning visitor gets the kept shop page with its own message (`sw.js`). A first-time visitor still sees Cloudflare's page.
- Not tried yet: a real chat app or a search engine reading the live site.

## New orders in the store

- `platform/web/src/staff/work.ts` compares each read of the waiting work with the one before. An order that became ready to prepare shows a notice on every staff page, and the number waiting stands on the browser tab and the app's icon.
- The sound is off until someone turns it on in the menu, for that device only (`chime.ts`). With it on, the page also keeps reading while another window is in front. It can be up to three minutes late.
- For a phone or tablet whose screen is off, a message goes through the browser's own free push host (Google, Mozilla, Apple or Microsoft). `platform/server/push.ts` decides who gets one, `platform/server/vendors/push.ts` signs and sends it, `platform/web/public/sw.js` shows it.
  - Off for a company until its owner, or a manager of the whole company, allows it under Organisation, Rules. Then each person turns it on in the menu of their own device. Buyers have no way in.
  - The message is empty. The words come from the device, so no order data leaves. The contact that push hosts ask for is the site's address (`ORIGIN`).
  - A web order is told right after its payment is recorded. A marketplace order is told in the sweep that brings it in, so up to 15 minutes later. A failed message is tried again in each sweep, eight times at most.
  - A device is forgotten at sign-out, when its session ends (10 hours after sign-in), at recovery, suspension or loss of the role, when its push host says it is gone, and when the company stops it. The same person gets it back at the next sign-in on that device, unless they signed out.
  - The signing key is made on the server the first time a company allows messages and is stored sealed with `APP_KEY`. A recovery copy holds neither the key, the devices nor the company's permission, so after a restore it is off until an owner allows it again.
  - On iPhone and iPad it works only once Rona is on the Home Screen ([Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)).
  - Not proven: a message arriving on a real phone. The tests use a made-up push host.
  - Cost: one row read for each web order, recorded payment and sweep while no device asked. Messages are outgoing calls, at most 20 in one run. The sweep also calls the marketplaces, up to about 25 times by reading the code (not measured), so together about 45 of the 50 that the free plan allows in one run ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)). Raising either number needs a new count. They add no Worker requests of their own.

## Room on the free plan

Measured on 2026-12-25 with `node platform/tools/load.ts` (30 seconds): 50,008 made-up orders, 200,011 stock movements, 200 partner bottles in three lots each, five stores and a warehouse, one company in one local database. Nothing here was measured on the live site.

| Daily limit of the free plan | Limit | Used before the first sale | Each sale | Room for sales a day in 5 stores |
| --- | --- | --- | --- | --- |
| Rows written ([D1](https://developers.cloudflare.com/d1/platform/pricing/)) | 100,000 | 1,169 | 77 | 1,276 |
| Rows read ([D1](https://developers.cloudflare.com/d1/platform/pricing/)) | 5,000,000 | 2,751,055 | 650 | 3,462 |
| Requests ([Workers](https://developers.cloudflare.com/workers/platform/limits/)) | 100,000 | 7,444 | 28 | 3,317 |

- The limits come from Cloudflare's own pages, read on 2026-12-24. They hold for the whole account and start again at 00:00 UTC.
- The day behind these numbers is an assumption: `day` in `platform/tools/load.ts`. It has 40 percent website sales, 50 product list views for each of them, three signed-in devices a store for twelve hours, ten owner reports, and a shop list brought up to date every ten minutes and read in full every hour. Change it there and run the tool again.
- **Storage fills first.** One database may hold [500 MB](https://developers.cloudflare.com/d1/platform/limits/). An order takes about 6.9 KB with its stock movements, payment, bookkeeping and log, of which about 0.6 KB goes after 60 days. That is about 78,000 orders: 18 months at 140 a day, 5 months at 500 a day. Moving old records out is built but switched off, see [Old records](#old-records).
- A request makes at most 17 trips to the database. The free plan allows 1,000.
- Processor time (10 ms a request on the free plan) can't be measured on a local machine. It is still open.

What keeps old history out of everyday reads, all in migration 0025:

- `running` holds the totals of the ledger, points and credits by month. Triggers write it. Never write to it or to `tender.banked` from a command.
- `shop_page` holds one finished product list for each market, for ten minutes at most. Commands named in `relists` (`platform/server/index.ts`) withdraw it at once. Quotes and orders never use it. After ten minutes `restock` (`platform/server/public.ts`) reads only the products whose stock moved, about 100 rows each. The whole list, about 12,000 rows, is read again after an hour, or sooner when a price, an approval, a batch date or a planned stop takes effect (`built`, migration 0032). A new command that changes what the shop lists without moving stock has to be named in `relists`, or the shop shows the change up to an hour late.
- Part of an order number is looked up in the newest 2,000 orders. A whole number is found among all.
- `INDEXED BY` is deliberate. Without statistics SQLite picks the primary key of `stock` and reads the whole company.
- Customers are found by the start of any word of their name, through `name_word` (migrations 0030 and 0031). Accents may be typed in capitals or small letters, and a tab or fixed space separates words. Among 20,000 customers a search reads 4 rows when nobody matches, against 20,001 before, 25 for a common first name with a rare second one, and about 5,300 for a very common name alone. When every typed word belongs to more than 5,000 people, the page asks for more of the name. Triggers write it: one row for each word of a new or changed name, which is not in the table above. Never write to it from a command.
- `platform/tests/history.test.ts` fails when an everyday request costs more after five times the history.

## Old records

A second free D1 database can take the records that fill the first one. It is **switched off**, and the second database does not exist yet. Code: `platform/server/archive.ts`, migration 0027 and `platform/archive/`.

| | |
| --- | --- |
| Can leave | Stock movements, the audit trail, and book entries of months that are closed and whose tax file is accepted |
| Always stays | Orders, payments, stock on hand, ledger totals, points, gift value, returns, recalls. Also lot receipts, refills, returns, trade sales, payouts and corrections, because later work reads them |

One pack moves in each 15-minute run. It is written to the second database, read back and compared by digest. Only then do the rows leave the main database, and a trigger refuses any other deletion. A run is skipped once half of a daily limit is used. The books, ledger, lot page, recall trace and audit trail read both databases.

Turning it on, for the owner:

1. `npx wrangler d1 create rona-synthetic-archive` in the deployment folder. The free plan allows [10 databases of 500 MB](https://developers.cloudflare.com/d1/platform/limits/) for the whole account.
2. `npm run platform:deploy`. It finds the database by name and prepares it. It never creates one.
3. Limits page, "Old records": choose how many months stay (3 to 120) and press "Dry run". It changes nothing.
4. Press "Turn on". A second person from finance, an owner or an administrator confirms.
5. Back up both databases from then on. For the second one: `node platform/tools/archive.ts export <config> <file>`, then `check <file>`. The key is `RONA_RECOVERY_KEY`.

"Turn off" stops further moves. Moved records stay in the second database and stay readable. Nothing moves them back.

Measured on 2026-12-25 with `node platform/tools/archive.ts proof 50000 200000` (16 minutes, local database): 424,738 records moved in 4,924 packs. 194 answers were compared before and after and none differed.

| | Off | On |
| --- | --- | --- |
| Main database for each order | 6.7 KB | 3.6 KB once its records have moved |
| Orders until 500 MB, everything kept | 75,000 | |
| Orders until 500 MB at 140 a day, 12 months kept | 75,000 (18 months) | 95,000 (22 months) |
| Orders until 500 MB at 140 a day, 3 months kept | 75,000 (18 months) | 128,000 (30 months) |
| Second database for each order | | 1 KB, room for about 510,000 orders |
| Rows written for each order | 77 | 116 |
| Room for sales a day in 5 stores | 1,283 | about 850 while moving keeps pace |

- It delays the storage limit. It does not remove it, because orders stay: 139,000 orders is the ceiling at any setting.
- At most 96 packs a day move, about 970 orders' worth. Skipped runs lower that.
- The file of the main database does not shrink. The freed room is used again, so start before it is full.
- Entries stay from the first month that is still open or whose tax file is not marked accepted. The dry run names that month and the reason, because the file can't be made again once the entries have moved (`MONTH_ARCHIVED`).
- The journal and order downloads on the audit page hold one month each and read both databases.
- Processor time on Cloudflare is not measured. Locally one pack took about 3 ms of the 10 ms that the free plan allows.
- None of this has run on the live site.

## Old personal data

An owner or finance sets the number of days under Organisation, Rules, "Days until personal data is removed". Nothing is removed until then. Take the number from the privacy policy, which has to say the same.

1. Set the days: at least 30. 0 turns the rule off again.
2. Every sweep then removes up to 40 orders' worth of names, addresses and gift messages, 40 guest names, the words of 40 closed care requests and 40 unused customer profiles for each company. The order, its amounts and its receipt stay.
3. These stay: orders that are open, on hold, on their way or coming back, profiles with points, a credit, a permission, an open question or a newer order, and requests that are open or about a skin reaction.
4. The audit shows "Old personal data removed" with the counts. What was removed can't be brought back, and a recall can no longer reach that customer.

Not covered: the words about a skin reaction, personal labels and reviews. Erasing one customer's data covers those. A recovery copy made earlier still holds what was removed since.

## Starting a real company

The demo data is only for the synthetic site. A real company starts empty:

1. Create a separate database and Worker for it, and apply the migrations. No tool here creates them, because that is the owner's decision. `platform:deploy` only handles the Worker `rona` and the database `rona-synthetic`.
2. `node platform/tools/begin.ts <address> ID "<registered name>" "<owner>" MY "<registered name>" "<owner>"` writes `proof/begin.sql` for the empty database and a private file with the owners' links, valid for 2 days. It sends nothing.
3. The owner signs in and follows **First steps** (`/staff/setup`): staff, store, payment account, tax rule, products, texts, product files, prices, stock, till. The last step opens the web shop and needs a second person (`shop.open`). A step that was sent for approval or review names the people who may decide, or says that nobody else holds the role yet. Below the steps, the page lists what can be added later (transfers and QR, delivery, visits, points, tax documents, gift value, marketplaces) and whether each is on.

The first sign-in shows the authenticator secret as a QR code on a computer and as a button on a phone. The code is drawn in the browser by `qrcode-generator` (MIT), so the secret goes to no other service.

In **Payments, Bank**, finance books a bank line that is no buyer's payment for what it is (`bank.book`): cash taken to the bank, a supplier, rent, salaries, tax, a refund or consignment settlement, or the owner's money. A line of a closed month is booked today and keeps its own day as `original`. The month page asks for the company's tax identity while the month still runs.

**Payments, Bank** and **Settlement** read a report as it was downloaded, CSV or .xlsx (`web/src/staff/parts/report.ts`). A person says which column is what, and the browser remembers it for that layout. Rows that can't be read are shown and need a tick before they are left out. No layout of a real bank or marketplace is built in, and none has been tried yet. A payout holds up to 1,200 lines.

**Prices** takes a whole price list (`price.load`, 500 a request) for one outlet and channel, now or from a chosen moment. The page shows the largest changes first. A price near or under cost is left out and named, because it needs a second person through `price.set`.

**Purchase orders** can be filled in from an order sheet (300 products at most). Rows without a quantity are passed over, a missing cost takes the last one, and lines that are complete fold to one row.

**Receiving** takes a packing list for one purchase order (`lot.load`, 300 lots a request). Each lot gets the same movements and journal as a single receipt. Two cartons of one lot are added up, more than the order waits for is refused, and everything goes to quarantine.

**Releasing a delivery.** Partner lots of one order can share one authenticity paper (`lots.vouch`, 100 at most); each still gets a record of its own. Safety reads it once and releases them together (`lots.clear`), only when the papers say exactly the same. Self-approval, received-by-reviewer and stale checks are the same as for one lot. Rona's own batches keep a file each, because retention samples and quality results belong to one batch.

**Filling up a store** (`transfer.load`, 300 lots): quantities start at what the store runs short of in three weeks, and the lot that ends first goes first. Each lot is a transfer of its own. `transfer.take` receives everything that arrived in full; a short line is received alone.

**Parcels in one go.** The dispatch page loads tracking numbers from a file (by our order number or the shop's), and marks many parcels as handed over or arrived with one note. Each parcel is still one `parcel.update`; the run stops at the first that is refused and names it. The list shows 300, with what waits for the store first.

**Waiting work stays on the list.** Marketplace orders that still have to be sent come first, the soonest deadline on top and overdue ones marked; the newest 100 follow. Messages that a shop refused or left unanswered, open returns, and cash shifts that are not sealed stay on their lists however many newer ones exist. Finished returns show the newest 100, not the oldest. The total of unpaid supplier bills counts all of them, also when the list stops at 300. Tests: `platform/tests/long-lists.test.ts`.

**Marketplace stock in one go.** Under Marketplaces, Stock, "Set many products" lists every matched product of one shop with what it may still offer: ready stock, less the safety stock and what other shops hold. One number fills in all of them. `allocation.load` saves up to 300 products together or none, and replaces messages to the shop that were not sent yet. For a shop on files, Needs attention offers the numbers as a CSV and records the ticked ones together; nothing is ticked beforehand. The CSV is a work list, not a vendor upload template.

**Picking in one walk.** Packing, "Walking list" shows what to fetch for every paid order at once, one line for each lot with its orders, and prints. Scanning stays per order. After an order is picked, the next one is one press away. Marketplace orders that are picked in full are packed together, one parcel each. The packing page puts the soonest deadline first; an order without one counts as due two days after it was placed.

**Hours and counts together.** Visits, "Open hours for several days" opens up to 200 visit times from a date range, weekdays and times. An hour that overlaps one the person already has is left out, so sending a week twice adds nothing. Under stock counts, a manager ticks the differences they have checked and approves them with one reason. Each count is still its own record, nobody approves their own, and it stops at the first one the server refuses.

**One answer after another.** On the approvals page, and on every list of reviewed records, the next request that waits for the same person opens in the same window once one is answered. Its reason starts empty, so no answer is given by accident. "Decide later" goes on without an answer. The stock counts page holds the oldest 200 and says so when more wait.

**Growth.** Performance shows sales by day, in weeks beyond 62 days, beside the same number of days just before, with the products that sold most and those that fell most. The figures add up as in the report: goods count once they are handed over, on the day of the order. A span over a year has no comparison.

**Finding orders and lots.** Orders are narrowed by store, payment and days besides number, status and channel. Under stock and lots, "Expires within 90 days" lists every lot in hand that runs out or has run out, soonest first, however old the delivery is.

**Care requests** start from the page of the order or customer they are about. A request keeps the number and name of an old order or customer, which the lists of the newest ones no longer hold.

**Older records in forms.** Matching a payment finds any order that still waits for money by its number, and merging a double profile finds the other profile by name. Counting stock, authenticity files and lot files find any lot by its number, product or barcode, and a tax document finds any order by its number. The lists show the newest first. What was chosen stays chosen while someone searches on.

**Whole files.** The page of one account and the sales behind a figure show their first rows and go on with "Show more". Their CSV file always holds every row: it is loaded in parts of 500, and nothing is saved when a part fails.

**Lists that go on.** Payments to check, purchase orders, the orders of one customer and codes to settle say when there are more rows and load them on request. `useGrown` in `office/parts.tsx` does this for a page whose list stands among other facts.

**Audit trail.** It is narrowed by person, kind of work and day. There is no index for this, because one would add a written row to every act. A step therefore looks through 5,000 entries, says how far back it got and offers the next step. A new act name has to be in one of `auditAreas` in `office.ts`; a test checks that. Archived entries are found by number only.

**Staff access.** People are found by name, role and store, and each account shows when it was last used, so access that nobody uses for 30 days can be removed. The day comes from the session, or from the audit trail once the session is gone.

**Past shifts.** The Tills page shows the newest 60 shifts and every shift that still needs work. Older ones load on request, by store and up to a chosen day.

**Tracing a lot.** A lot's page and the `trace` view say when there are more than 100 orders or movements, and load more on request. A recall was never cut: it writes one item for every order. A printed table holds every row it has loaded, also those a screen draws only on request.

**Past payouts and bank lines.** `settlements` brings what still waits and the newest 60 of each. `payouts_past` finds any of them by number or amount, and the pages load older ones from it on request.

**Store visits.** The schedule can be opened for any day, also a past one, and for one store. It reads its times through the index, so old visits cost nothing. A schedule with more than 400 guests ends before the first time whose guests are missing, and says so.

**Finished records and the free plan.** The timed job, an order's page, the marketplace page and the consignment totals find open work through an index and skip what is finished. With 3,000 finished rows of each kind the timed job read 57,000 rows in each run and now reads 113; an order's page read 3,000 and now reads 11. Migration 0037 adds the indexes. `unsettled` in `server/core.ts` finds consignment items without a statement, supplier by supplier. `tests/history.test.ts` fails when one of these reads grows with age. Payouts, purchase orders and supplier invoices are still read by market on their own pages.

**Empty lists.** An empty list names what is missing (`none.*` in `web/src/staff/office/lang.ts`). A list that is empty because of a choice above it says how many records that choice hides. Use the plain `none` only inside a detail that already has its own heading. The state of the marketplace shops on Today shows only to roles that can open the marketplace page.

**Which price counts.** The `sku` view gives each approved price a `stage`: `now`, `later` or `over`. A price is over when it ended or a later one for the same place and channel started. Only prices in use have a margin line, and the Prices page leaves out those that are over. A price for one outlet counts before a price for one channel.

**Opening data** reads any CSV or .xlsx sheet of products, suppliers, stock or open orders under its own column names. A sheet over 200 rows is checked in parts of 200, and the next part comes up by itself.

**Marketplaces, Listings** takes a shop's whole product list (`listing.load`, 400 items a request). An item is matched when its SKU code is ours and the one size in its name is the same. Everything else waits for a person, and a match that a person made is never changed.

**Marketplaces, Orders** reads an order export the same way, up to 250 lines. A person says what each status means, and an order with one unreadable row stays out whole. Only the chosen columns go to the server, so buyer names and addresses stay on the device. An export without line numbers gets line names that start with `row.`. When the shop's API later sends the same order, `ingest` matches the lines by product, quantity and price and takes over the shop's own numbers. If they do not match, the order is held as `LINE_SOURCE` and not booked twice.

One bank line can stand for up to 500 payments (`bank.match`). A payment provider's report ticks the payments that it names by reference, and shows the ones RONA does not know or whose amount differs. The difference to the bank line is the stated fee.

A supplier invoice (`po.invoice`) stays on **Suppliers and partners, Bills** until a bank line pays it. One line can pay several bills of one supplier, each in full and once. The list shows what arrived on the order next to what was billed, and **Today** names bills due within 3 days. Finance corrects or withdraws a wrong bill (`po.invoice_fix`) until it is paid.

Products and opening stock can come from sheets on **Opening data**. `onboard.apply` turns the accepted rows into products with prices, or into lots in quarantine, after a second person agrees. Opening stock is booked against `opening_balance`, never as a debt to a supplier. Supplier and pending order sheets are only checked.

`platform/tests/begin.test.ts` walks the whole path in both markets from an empty database to a store sale and a web order. `tests/acceptance/screens/walk.test.ts` does the same by hand in a browser, from the owner's link, and `empty.test.ts` opens every page of all roles while the company is still empty.

To try it locally, run `npm run platform:build`, then `node platform/tools/dev.ts --dist --empty`. It prints the two owners' links. `/__dev/login?as=<role>` hires anyone else.

While the web shop is closed it says so in the visitor's language. Orders, memberships, gifts and visits that already exist still open. On a live shop its pages then tell search engines not to list them, and the site map leaves that country out.

## Reopening a stopped company

An owner can stop a whole company under Organisation. It signs everyone out, closes its shop and has no button to undo it, so that a stolen owner account can't undo it either. Whoever holds the Cloudflare account reopens it from the deployment folder (`platform/wrangler.jsonc` is written there by the deployment), after the reason in the audit trail is settled. Name the market, `ID` or `MY`:

```sh
npx wrangler d1 execute rona-synthetic --remote -c platform/wrangler.jsonc --command "UPDATE entity SET state='active' WHERE market='MY' AND state='suspended'"
```

The shop opens again at once. Everyone signs in afresh with the access key and code they had. The same command with `SELECT name,market,state FROM entity` shows the state before and after. The line is run by a test, not yet against the live database.

## Address

- The site belongs at `https://rona.<account subdomain>.workers.dev`, so its Worker is named `rona`. It was `rona-synthetic` before; the database keeps that name.
- Rename the Worker, never deploy a second one: `APP_KEY` lives only in the Worker and seals authenticator secrets, contacts, push keys and marketplace grants in the database. A new Worker would get a new key and could not open them. The API call is `PATCH /accounts/<account>/workers/workers/<worker id>` with `{"name": "rona"}`. `platform:deploy` stops while only `rona-synthetic` exists.
- After a change of name or account subdomain, run `platform:deploy` once: it reads the address from Cloudflare's answer and stores it as `ORIGIN`. Links, marketplace callbacks and the push contact use that value.
- Accounts are not tied to the address. `owner.ts` uses the address of the last deployment. What a browser holds is tied to it: people sign in again, turn on order notices again and add Rona to the Home Screen again.
- Marketplace apps name the callback and push address exactly. None is registered yet, so register them with the new address (docs/commerce/SELLER_ACCESS.md).

### Files that are not there yet

For up to a minute after a release, a server can send the new page before it has the new files. `not_found_handling` is `none`, so a missing file reaches the Worker, which answers 404 with `no-store` (`page` in `platform/server/head.ts`). With the single-page setting the missing script arrived as a page, and browsers kept it for a year. The price is one Worker request for each direct opening of a bag, checkout, order or staff address. `platform/web/public/assets/early.js` fetches the files again and opens the page anew, five times at most.

## Publishing from Cloudflare

Chosen by the owner on 2026-12-29. It works once the owner has done steps 1 and 2 in the dashboard. `npm run platform:deploy` can run on Cloudflare's own build machine (Workers Builds), so no personal computer is needed. The Free plan includes [3,000 build minutes a month](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/).

1. In the dashboard: Workers & Pages, `rona`, Settings, Builds, Connect, and choose this repository. Production branch `release/live`, preview builds for other branches off, build command empty, deploy command `npm run platform:deploy`, root directory empty. Under API token choose "Create new token", so that no other project's key is used or changed.
2. The build key that Cloudflare makes has no access to D1. Add Account, D1, Edit to it. This key reaches every Worker and database of the account, not only Rona's.
3. Run all checks on a round, then push that commit to `release/live`. `platform/tools/cloud.ts` refuses every other branch.
4. The build log shows the restore point, the plan proof and the look at the live site. It shows no key and no invitation.

The build machine sets `WRANGLER_CI_OVERRIDE_NAME`, which wins over every configuration file. The deployment takes it out, because its test of the plan would otherwise go to the live Worker. It also sets `WRANGLER_CI_MATCH_TAG`, with which Wrangler deploys to the connected Worker only. The test of the plan alone leaves that out, because it uses a Worker that does not exist; the real deployment keeps the check.

## Random shop days

`node platform/tests/days.ts [first seed] [how many] [steps]` plays random days of sales, returns, counts, transfers, gift value, consignment, recalls, trade orders, purchase orders, corrected costs and merged customers, some at the same moment. After them stock, payments, points, gift value and the books must agree. `SHOW=1` prints what was done and refused. Two short days are part of the regular tests (`platform/tests/agree.test.ts`). A failure prints the seed that repeats it.

## Outside this repository

- Live marketplace calls: no partner app credentials or seller grants exist. Packing, handover, labels, prices, names (Shopee and TikTok Shop) and reading returns are built and switched off, tested with made-up answers only. What is left out and why is in `docs/commerce/VENDOR_APIS.md`. `docs/commerce/SELLER_ACCESS.md` lists what the owner supplies. The build environment cannot reach the vendor sites, so their pages were read in a normal browser. `docs/commerce/VENDOR_APIS.md` has the facts, and Shopee's signature is unproven until a sandbox or live call succeeds.
- Cloudflare deployment: the synthetic build is live on Workers Free with its own D1 database `rona-synthetic` (Worker: see Address); its health address names the revision. On the first version, `08c30a8`, a pickup order was placed, looked up and cancelled there in both markets on 2026-12-24. Owner sign-in, delivery, payment and load are not tested on the live site. `npm run platform:deploy` publishes a new version from the computer where Wrangler is signed in. Run `npm run platform:build && npm run platform:rehearse` first.
