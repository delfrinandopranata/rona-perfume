# Open defects

Found by the independent tests on 24 December 2026 against `build/platform` d0baf2b. Every defect in the earlier list passes its test on this revision. Run one test with:

    node --test --test-name-pattern='R096.1' "tests/acceptance/server/*.test.ts"

| Severity | Check | Observed | Expected |
|---|---|---|---|
| High | X01 | `order.address` repeated with an already used idempotency key returns the stored answer, and `index.ts` then opens the address again. It still works after the order is finished and leaves no new audit entry. The same pattern is used for `trade.address`, which was not tested | Each time an address is opened, the state and access are checked and it is recorded |
| Medium | X01 | The staff read `order` opens the delivery address for a warehouse worker or manager with no audit entry, so `order.address` can be skipped | An address is opened only by the recorded command |
| Medium | R096.1 | `customer.erase` removes the name, recipient and message from `orders.gift` and leaves the sealed delivery address | The address goes too once the parcel is delivered, or the retention reason and end date are recorded |
| Low | R016.2 | The release gate misses `DROP  TABLE` written with two spaces or a line break, and `DELETE FROM` in a migration. No current migration does this | The gate refuses any removal |

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, and the deployed Cloudflare account. The marketplace checks use stand-in sellers.
