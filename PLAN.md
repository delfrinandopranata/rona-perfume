# Rona · perfume commerce for Indonesia and Malaysia

The first customer journey starts with three samples. A visitor compares Rona Pagi, Sela and Bara with a sealed partner perfume, selects a discovery set, collects it, then uses a qualifying credit toward a full bottle. The retailer should be able to trace every vial, explain every price, find the order on any permitted channel and match the money to the bank.

## Direction

Build one application for **both countries and both business models from the first migration**. This includes Rona’s own brand, contract manufacturing records, outright resale and optional consignment. Begin with separate domestic stock pools, separate currency books and pickup. A business can sell in one market while the other market remains in testing. Cross-border delivery, repacking, decanting, refills and outbound messaging require independent eligibility. Never imply that Rona already owns a licence, partner relationship, registered mark or actual fragrance line.

The customer experience is a responsive installable website for iOS, Android and desktop with Bahasa Indonesia, Bahasa Melayu and English. The staff experience covers the consultation counter, cashier, warehouse, studio, buyer, safety desk, channel operations, finance and ownership. Start with one operating organisation capable of multiple legal entities and locations. Avoid requiring a standalone native app or a firm server.

## Scope map

The [delivery register](docs/build/BACKLOG.md) links all 30 detailed module briefs. The [machine-readable work list](specs/requirements.json) and [spreadsheet import](specs/requirements.csv) carry the same 120 commitments. Read [research findings](docs/research/FINDINGS.md) before implementing commercial rules. Every feature needs a permission decision, error and recovery states, localisation and acceptance evidence.

| Wave | Modules | Demonstration required to exit |
|---|---|---|
| 0 · Foundations | M01–M04 | Two synthetic entities in ID and MY, no cross-store access, authenticated staff, accessible shell, restore and free-plan failure simulation |
| 1 · Product and supply | M05–M11 | Receive an owned lot and an authorised partner lot. Quarantine a suspect delivery. Build a traceable discovery set. Show separate market offers. |
| 2 · Selling | M12–M16 | Find, reserve and settle a pickup through the counter and website. Race for the last bottle, return it and reconcile the closing shift. |
| 3 · Channels | M17–M22 | Reconcile all eight target storefront routes from fixtures. Demonstrate a duplicate, migrated order, partial refund, delayed payout and failed allocation. Real grants are independently gated. |
| 4 · Service and books | M23–M28 | Run a component recall, opt-out, credit reversal, restricted service, wholesale order and accounting close. |
| 5 · Launch | M29–M30 | Review content and sales rights, rehearse migration, test both countries, document live readiness and run a recovery exercise. |

## First working sprint

1. Run the starter checks and preserve its read-only preview. Create a separate migration path for private operations in a development database. Seed two sellers and two locations using the same SKU codes and different price books. Staff from one entity must learn nothing about the other through counts, URLs, reports, logs or exports.
2. Build the minimum production-shaped path across the waves. Implement staff login, one owned offer, one sealed partner offer, a released lot, a hold, market quote, one atomic reservation, an attended pickup and a reconciled mock tender. Use the approved platform architecture in [design and engineering](docs/build/ARCHITECTURE.md).
3. Introduce channel mappings early. Use the existing [canonical fixture](fixtures/channel-orders.csv) alongside the first POS path. Demonstrate a conflict between a counter sale and an allocated marketplace unit. A disconnected marketplace retains its last unresolved exposure.
4. Build the sample journey. Track components, credit eligibility and later conversion. Revoke the lot and trace it from component to customer, including uncollected orders and open shipments.
5. Add the read-only authorisation and import workflow from [channel operations](docs/commerce/MARKETPLACES.md). Test failed authorisation, reauthorisation, unmapped variant, late cancellation, FX mismatch and settlement adjustments before implementing any publishing action.
6. Continue every wave. Update [status](specs/status.json) with evidence and [handoff](docs/build/HANDOFF.md) on each session. A successful pilot never changes the status of a complete business module by itself.

## Non-negotiable outcomes

- Every sale, return or adjustment has an accountable actor or source, business date, seller, currency, immutable document number, relevant product revision, price and lot evidence. Preserve historical facts through reversals.
- Product release is specific to the responsible entity, version, territory, format, distribution channel and date. An own-brand approval does not release a partner, miniature or refill automatically.
- Use one pool per physically shared supply, respect confirmed channel limits and track unresolved exposure after outages. Remote writes are asynchronous. No database transaction spans an external provider.
- Capture only minimum necessary customer data, keep public and private files separate, deny unauthorised exports and rehearse deletion after restoration. Never transmit personal, payment or supplier information to public code, analytics or a coding assistant.
- Operate within [Cloudflare Free](docs/operations/CLOUDFLARE.md). Treat unknown costs as blocked. No automatic upgrades or silent use of a paid tier. Keep unsupported live features visible as pending work with a safe operator path.
- Review the [ledger examples](docs/commerce/LEDGERS.md), [release exercises](docs/operations/ACCEPTANCE.md) and [design guidance](docs/build/DESIGN.md) as part of acceptance. A screen with no authorised backend is incomplete.

## Daily routine after authorised launch

Open by checking recalls, seller connectivity, unprocessed orders, stock lag, promised dispatch and cash float. During operation prioritise safety, paid obligations, fulfilment exceptions and expiring disputes over campaign updates. At each handover reconcile open reservations, pending external commands and discrepancies. At close compare store shifts, platform statements, tender evidence and physical exceptions per entity. Weekly review pricing, channel contribution and slow stock. Monthly rehearse recovery, recertify privileges, check data retention and reconcile all infrastructure bills.
