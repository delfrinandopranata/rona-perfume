# Engineering contract

## What is included

The pilot is dependency-free browser code, a read-only Worker, one synthetic D1 migration and a Node 24 SQLite development harness. The browser never receives seller keys. The separate command-line importer exercises internal mapping and stock holds against disposable SQLite. It is deliberately outside the public Worker. Keep Node-only imports and filesystem access out of production Worker modules.

## Target runtime

Use TypeScript for production domain commands, a precompiled responsive UI with locally bundled assets and small Worker handlers. Use a supported React build and accessible shadcn/ui components as the design baseline. Retain the lightweight pilot as a regression specimen until the real screens pass. Store approved public catalogues in static assets with a defined freshness boundary. A public price is an invitation to request a fresh quote. No client-provided amount or cached offer authorises payment.

```mermaid
flowchart TD
  Visitor[Customer] --> Web[Public storefront]
  Staff[Staff and till] --> Ops[Private workspace]
  Web --> Guard[Worker policy and commands]
  Ops --> Guard
  Guard --> Data[(D1 market ledger)]
  Data --> Jobs[Leased outbox]
  Jobs --> Seller[Approved seller API]
  Seller --> Inbox[Verified event inbox]
  Inbox --> Guard
```

Prefer one D1 database per independently operated market for the first small rollout. Keep inventory, sales, payments, journal and obligations that commit together inside a single database. Never distribute one cash transaction across databases. Central reporting uses separate de-identified snapshots with a currency label and source cutoff. Staff sessions must establish a verified entity and allowed binding. Never choose a database solely by user input. No production data or code secrets in environment previews.

## Records and invariants

| Aggregate | Stable identity and minimum facts | Guard |
|---|---|---|
| Catalogue and offer | House, scent, SKU, pack revision, seller, market, channel, price edition, release version | One effective authorised revision for the given sale |
| Supply | Owner, location, lot, release state, movement reference, quantity, unit, source and destination | Inventory journal conserves measured units. No negative availability. |
| Kit | Assembly, recipe edition, component lot, quantity, resulting lot | Withdrawal follows the whole dependency graph |
| Sale | Seller, order, line, channel, offer snapshot, integer amount, currency, business day, status version | One effect per source and operation. No mixed currency basket. |
| Tender | Intent, merchant, provider reference, currency, amount, evidence state | Unique confirmed tender. Restrict returns to actual captured value. |
| Channel | Connection, scope, origin, warehouse, external ID, alias registry, cursor, freshness, last acknowledged offer | An opaque ID stays a string. A connection is never evidence of a supported operation. |
| Review | Actor, allowed scope, reason, object revision, expiry, action, reviewer | A material change invalidates earlier approval |
| Accounting | Entity, journal, period, book, line, currency, amount, ledger account | Balance by entity and currency, append reversals only |
| Messaging | Outbox and inbox ID, minimal object references, policy revision, lease, attempt, last result | No raw third-party payload in general logs |

Use composite keys including entity and applicable market on foreign references and uniqueness. Use explicit bound queries and require scoped repository access for reads, counts, joins, exports and writes. SQLite has no automatic tenant policy for these tables. Check role, store, object, version and expiry inside the write. Never persist request context between calls. Use integer rupiah and sen with safe arithmetic, explicit rounding rules and overflow tests. Store UTC instants and the actual local business date with its IANA timezone.

## Safe mutation pattern on D1

1. Authenticate the session, enforce CSRF protections, input schema, grant scope and current user access. Resolve the natural person and allowed seller before any replay result.
2. Scope each idempotency key to entity, actor or verified integration, operation and stable business ID. Compare a canonical payload digest. Reject a changed replay. Recheck access on identical retries.
3. Use a single SQL statement with guarded triggers or a prepared [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/) with statement failure on invariant breach. Guard all lines of one basket, current price, stock, active releases, expected version, unique operation and quantity. A conditional update that affects zero rows is still valid SQL. Force an explicit check failure in the same unit before dependent inserts or derive every dependent mutation from a proven claim. Never issue raw BEGIN or COMMIT through D1. The local SQLite harness uses those statements only in development.
4. Commit holds, immutable prices, order lines, receipt or pending reference, event and outbox atomically. Retry conflicts only after reading the canonical result. No external call before commit. Resolve ambiguous timeouts by checking effect identity.
5. Claim work through an atomic conditional update with expiry, bounded retry and lease ownership checks. Recheck permits immediately before sending, store evidence and compare with external truth. Use one bounded scheduled sweep within verified Free limits and manual catch-up when necessary. A missed trigger never implies completion.

## Suggested API and adverse cases

| Endpoint | Input | Success | Failure |
|---|---|---|---|
| GET /api/demo | market=ID or MY | Synthetic stock only. This is the sole supplied Worker API. | 400 invalid market, 405 mutation, 503 unavailable |
| POST /v1/quotes | market, opaque SKU quantities, fulfilment choice | Current authorised quote with exact expiry and components | Stale or unavailable offer, unverified shipping lane |
| POST /v1/orders | quote ID, version, idempotency key | Frozen lines and holds or authorised replay | Price revision, shortage, stale scope |
| POST /v1/receipts | tender, authorised merchant reference, order version | Paid only after verified evidence | Conflict or pending external check |
| POST /v1/channel-imports | reviewed mapping, fixture or protected staging ID | Validation report and proposed diff | Restricted identifiers or ambiguous identity |
| POST /v1/returns | refundable line, reason, delivery and inspection state | Return authorisation and inspection plan | Double refund, expired permission |
| POST /v1/holds | exact lot, case ID, reviewer | Immediate internal hold and channel action list | Unauthorised request, unresolved target |
| GET /v1/settlements | seller, currency, period, cursor | Permitted lines, totals, coverage and exceptions | Unknown data stays unknown |

## Security and failure handling

Use maintained authentication libraries compatible with Worker CPU limits. Require staff MFA, secure HttpOnly SameSite session cookies, explicit origin checks, throttled login, short-lived step-up actions and revocation. No browser secret, customer data in URLs or arbitrary provider hostnames. Minimise authorised API fields and log only structured reason codes and opaque references. Keep vendor links on allowlists. Never proxy untrusted documents through the public asset path. Use restricted role-based evidence handling. Unsupported upload security means that upload feature stays off.

For a suspected credential leak pause the affected connection, revoke credentials, preserve redacted evidence, check orders and listing differences through a separate approved session, assess privacy notifications with the accountable owner, rotate credentials and resume read-only before any writes. Rehearse unexpected deletion, account loss and failed deployment with the same seriousness as an oversell.
