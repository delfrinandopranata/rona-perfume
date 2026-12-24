# One stock ledger, multiple selling channels

## Coverage and partner evidence

These are planned adapters. The executable fixture processes a common internal CSV format. It makes no vendor request. File access, API eligibility and charges must be established separately for every seller. Use legitimate partner onboarding. Never ask for seller passwords, scrape a dashboard, reproduce a private signature from an example or rely on a market’s API contract in another country.

| Route | Access research and first implementation | Prove before enabling writes |
|---|---|---|
| Shopee ID and MY | Start at [Shopee Open Platform](https://open.shopee.com/). The regional developer pages were inaccessible during research. Confirm current seller eligibility, allowed application type, shop authorisation, versioned products and orders, notification verification, rate windows and any fees inside each account. | Verified shop identity, one item with two variations, signed test notification or approved polling substitute, cancellation, campaign inventory restrictions and payout sample. No assumed endpoint or token lifetime. |
| Lazada ID and MY | Follow [authorisation](https://open.lazada.com/apps/doc/doc?docId=121782&nodeId=45695), [API explorer](https://open.lazada.com/apps/doc/api) and [seller identity](https://open.lazada.com/apps/doc/api?path=%2Fseller%2Fget). Pin venture, app, shop and permissions together. | Prove refresh and disconnect, item-level status, partial package, quantity update and a late statement adjustment. Never reuse one venture’s token for another. |
| Tokopedia ID and TikTok Shop ID | [Integrated Seller Center launch](https://newsroom.tiktok.com/in-id/tokopedia-dan-tiktok-shop-seller-center-resmi-diluncurkan) and [seller clarification](https://newsroom.tiktok.com/in-id/memahami-tokopedia-tiktok-shop-seller-center-mitos-vs-fakta) show why provider identity and storefront origin must be separate. Inspect the shop’s [Partner Center](https://partner.tiktokshop.com/) grant, migration status, order detail and inventory topology. A shared console alone does not establish API coverage or a shared namespace. | Verify a canonical alias map including pre-cutover returns, channel origin and inventory pool. Suspend ambiguous matches. Replay an order seen through two sources and verify one financial and one physical effect. |
| TikTok Shop MY | Discover Malaysia app and shop rights independently. Use [Partner Center](https://partner.tiktokshop.com/) to confirm supported fields and logistics. | Separate Malaysian seller, warehouse, currency, affiliate adjustments, grant and quota. No automatic Indonesia extension. |
| Blibli ID | [Registration roles](https://seller-api.blibli.com/docs/sections/20239/contents/21127?title=registration), [seller key guide](https://seller-api.blibli.com/docs/sections/20241/contents/21131) and [order list versions](https://seller-api.blibli.com/docs/services/66/operations/orderListV2). Confirm own seller versus enabler, current API version, required key and signing process. | Prove seller identity and pickup point, SKU mapping, pagination, cancellation and acknowledgement. Keep key material server-side. |
| Additional partners | Use the same contract for an approved distributor, ZALORA or another commerce channel. Treat assisted WhatsApp orders as operator-entered orders with permission and no messaging automation. | Establish official access, rights, PII rules, fees, stock source, dispute route and offboarding. Begin at disabled. |

## State machine per operation

An operation moves from disabled to fixture tested, then authorised read, shadow comparison, limited write, monitored write or paused. File mode is a distinct route. Support independent switches for offers, price, stock, order reads, cancellations, packing, labels, returns, statement reads and messaging. A read grant cannot enable any writes. Missing endpoints remain explicit assisted tasks.

1. Create a connection with country, seller, connection owner, warehouse map, authorised operator and approved data use. Record the currently permitted scopes, endpoint hosts and dated terms. Keep app secrets in Worker secrets. Treat shop tokens as restricted encrypted data with versioned key custody. No credentials, webhooks or real exports in Git, browser storage, support logs or Claude.
2. For applicable authorisation flows bind a single-use state to actor, tenant, callback and expiry. Exchange server-side. Verify seller and region, reject replay and use a single refresh lease. Pause on revocation, rotate secrets, confirm residual subscriptions, preserve outstanding commercial obligations and expire affected caches.
3. Verify the provider-specific notification contract against the original bytes, including replay protection where supported. Persist a minimal inbox receipt before acknowledgement. Ignore unverified requests. Confirm consequential changes through the approved order detail source. If push is unsupported, use a bounded cursor poll with overlap, stable tie-break and reconciliation. Checkpoint only after the whole page commits.
4. Split provider, account namespace, verified shop, external order and line identities from fulfilment, payment, refund and statement identities. Deduplicate event delivery separately from business effects. Require a verified immutable alias before merging legacy, current or multi-source records. Hold ambiguous cross-channel matches and reserve exposure conservatively.
5. Resolve the listing through seller, storefront, warehouse, item and variation. Compare product eligibility, currency and current stock. Store the provider promise even when local reservation fails. Open an oversell case immediately, stop new allocations and assign a human. Never silently cancel a paid order.
6. Dispatch only an authorised, versioned outbox intent. Pull status before retrying uncertain effects. Respect endpoint- and seller-specific limits, backoff with jitter, retry deadlines, poison-event review and a manual exception owner. A local commit cannot guarantee exactly-once vendor delivery.
7. On disconnect freeze advertised allocation. Verify remote delisting or reduction before reassigning units. A manual seller-centre change is a separate recorded action. End each shift with an external orders, parcels, quantity, disputes and payout comparison.

## Product contract for the implementation

| Adapter operation | Input and output | Recovery |
|---|---|---|
| discover / verify / revoke | Verified grant handle to scoped capability record, rate and expiry | Freeze only the affected shop and notify its owner |
| mapOffer / previewDiff | Seller listing snapshot to reviewed SKU, warehouse, scope and desired state | Hold unknowns. Redact cost and confidential supplier data |
| pageChanges / getOrder | Cursor window or stable ID to order lines, source revision, origin and fulfilment evidence | Backfill missing windows, compare versions and resolve ambiguity |
| publishAllocation | Approved absolute quantity, expected revision, operation key to vendor receipt | On timeout preserve maximum unresolved exposure and read back |
| confirmPackage / requestLabel | Exact item set, warehouse and permitted service to reference and deadline | Do not create a second package if outcome is uncertain |
| getReturns / getSettlement | Source items, adjustments, period and immutable receipt to financial bridge | Reconcile independently of shipment status |

## File rehearsal

Run `npm run import:demo`. [Example orders](../../fixtures/channel-orders.csv) use a restricted Rona interchange format. Each row is a new synthetic reservation intent. The file is already normalised. Raw marketplace exports need a separate reviewed parser for that seller, language, header version and date format. The fixture assumes a verified shared namespace for the two Indonesian storefronts. Production must prove that assumption or use distinct namespaces and an alias registry.

Use UTF-8, comma delimiters, the exact header, no quoting and one order line per row. Identifiers retain leading zeroes. Amounts are unit prices in whole IDR or MYR sen. The demo rejects blank identifiers, invalid numbers, unknown listings, conflicting duplicates, spreadsheet formulas, excessive length and batches above 250 rows. It rolls back the scratch batch on any error. Real imports need private staging, source provenance, validation totals, per-order atomicity, explicit signed review, every failed row visible and export neutralisation. No real personal data belongs in this fixture.

**Pass condition** · Nine rows produce eight reservations and one duplicate. Replaying all nine adds zero reservations. Five units are held in ID and three in MY. A changed repeated line, shared identifier with conflicting origin, unknown SKU or stock exhaustion generates an exception with no additional inventory movement. This tests only the normalised path.
