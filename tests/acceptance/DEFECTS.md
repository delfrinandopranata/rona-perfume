# Open defects

24 December 2026, `build/platform` c49d07f, synthetic data on a local D1 engine. All three were found in Indonesia. The code is the same for Malaysia. The tests are in `server/scope.test.ts`.

| No. | Check | What happens | Expected |
|---|---|---|---|
| 17 | R006.3 | A person whose role covers one store can read rows of the other stores of the same seller. The list is below | Only rows of the stores the role covers, or a refusal |
| 18 | R006.3 | Finance limited to one store reads company figures in `books`, `ledger`, `margin` and `export` (journal), and the sampling cost in `report` | Figures of that store, or a refusal |
| 19 | R006.3 | An adviser in store A who is also a cashier in store B sees the payments on orders of store A. An adviser alone does not. `order` asks if the person holds the role anywhere, not in the store of the order | A role counts only in its own store |

Reads behind number 17:

| Read | Rows of other stores | Roles limited to one store |
|---|---|---|
| `audit` | Entries about orders, returns, shifts, counts, testers, visits, quotes | manager, finance, safety, admin, owner |
| `docs`, `doc` | Trade quotes | manager, buyer, finance, owner |
| `shoporders` | Marketplace orders | manager, channels, finance, owner |
| `settlements` | Marketplace orders | channels, finance, owner |
| `export` (orders) | Every order | finance, owner |
| `lot`, `trace` | Orders and stock movements | manager, warehouse |

The test leaves out `lot` and `trace` for safety, studio and owner, and `recall` for safety, manager and owner, because a recall follows a batch through every store. Those roles do see order numbers of other stores there.

No role of one seller saw a row of the other seller. The order and product search behind the new finder stayed within the store.

The stock count defect of the fourth round is closed on this revision.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
