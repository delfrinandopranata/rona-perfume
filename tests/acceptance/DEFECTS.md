# Open defects

Found by the independent tests on 24 December 2026 against `build/platform` 85901f0. Each line names the failing test. Run one with:

    node --test --test-name-pattern='R071.2' "tests/acceptance/server/*.test.ts"

| Severity | Check | Observed | Expected |
|---|---|---|---|
| High | X01 | A store manager of one seller can run `ops.mode` BLOCK and stop checkout for every seller. The setting is stored for `*` | A seller's staff change only their own seller |
| High | X01, R007.2 | A manager of Seminyak approves a refund raised at Senopati | The approver must cover the outlet of the request |
| High | R015.2 | Restoring a copy fails with `REFUND_CEILING` when an order was placed and refunded after the copy. `later()` carries the refund and journal and not the order, tender or lines | The later sale and its refund are carried over, or the run names what it cannot carry |
| High | R032.1, R061.2, R062.1, R064.1 | After a dossier is suspended, paid orders can still be picked, packed for a carrier and collected | A suspended document blocks new fulfilment at once |
| High | R071.2 | A cancellation row for 1 unit of a 3-unit line releases all 3 units | Only the cancelled quantity is released, or the row is held for review |
| High | X09 | Importing one 40-line order makes 131 database calls. Workers Free allows 50 | Every accepted file can be applied within the limit |
| Medium | R080.2 | After an origin conflict between Tokopedia and TikTok, stock is still written to the shared pool | Both writes stop until someone compares them |
| Medium | R082.1 | A Blibli row with an empty pickup point is accepted at the listing's default point | The line goes to review |
| Medium | R094.2 | A person who withdraws email marketing on one profile stays in the audience through another profile with the same address | The address leaves marketing before an export |
| Medium | R103.1 | `doc.move` sets a refill record to `ready` with a failed inspection and the wrong source lot, without `refill.finish` | Only the checked command makes a refill ready |
| Medium | X05 | A duplicate returns `connection.route, connection.shop` to the browser | No table or column names in replies |
| Medium | X01 | `DUPLICATE` tells one seller that another seller already uses a shop ID or a staff handle | A reply that reveals nothing about other sellers |
| Medium | X08 | The database accepts `stock.qty = 1.5` | Unit and money columns refuse fractions |
| Low | R096.1 | The encrypted name stays in `orders.gift` after a customer is erased | The name is cleared, and the receipt stays |
| Low | R115.2 | Campaign tracking accepts `jalan-rahasia-12` | No address or sensitive segment in tracking |
| Low | X04 | `do/constructor`, `do/toString`, `do/__proto__`, `docs?kind=__proto__`, `export?table=__proto__` and an object as login handle return 503 | A client error |
| Release | R013.1 | `npm run platform:gate` fails: 12 server files insert without a column list | The gate passes |
