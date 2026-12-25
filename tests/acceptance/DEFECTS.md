# Open defects

25 December 2026, `build/platform` 62fce5f, synthetic data on a local D1 engine. All were found in Indonesia. The code is the same for Malaysia. The tests are in `server/acts.test.ts`.

Each action below was tried by people whose role covers the second store only, on something that belongs to the first store. It went through. The expected answer is a refusal. When one role succeeds, the record has changed, so the other roles of the same action could not always be judged.

| No. | Check | Actions that go through | Roles seen |
|---|---|---|---|
| 20 | R006.3 | A connected shop that ships from another store: `import.stage`, `import.reject`, `listing.save`, `alias.order`, `connection.retry`, `connection.test`, `offer.check`, `offer.send`, `outbox.confirm`, `shopreturn.close` | channels. Also owner for `connection.test`, manager for `offer.check` and `shopreturn.close` |
| 21 | R006.3 | A customer whom only another store has served: `customer.verify`, `customer.erase`. The profile itself is refused to the same person | care, and adviser and manager for `customer.verify` |
| 22 | R006.3 | Matching a waiting payment to an order of another store: `tender.match` | finance |
| 23 | R006.3 | A personal label for an order of another store: `doc.move` to approved and printed, `label.reprint` | manager, adviser |
| 24 | R006.3 | Opening a return for an order of another store: `rma.open` | cashier |

Number 24 is a defect only if a customer may not return goods at any store. No document says which it is. `rma.receive` fits the same question: a warehouse person of the second store could take in a return of the first store at their own store.

Closed off as expected: 54 other requests on orders, payments, parcels, returns, stock, counts, prices, tills, visits, trade orders and care requests, and every action marked as company-wide.

Not judged as defects: `lot.hold` and `lot.reject` work from any store, and they change the batch in every store. `gift_value.cancel` and a cash `refund.confirm` through the person's own till were not tried.

The three defects of the fifth round are closed on this revision.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
