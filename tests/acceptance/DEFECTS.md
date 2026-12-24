# Open defects

24 December 2026, `build/platform` 4dd9366, synthetic data on a local D1 engine.

| Check | Market | What happens | Expected | Test |
|---|---|---|---|---|
| R006.3 | Tested in ID, same code for MY | The `lots` view gives a manager of one store the open stock counts and open testers of every store in the country. The start page counts the same work correctly, per store | Counts and testers are limited to the stores of the person's role, as `dispatch` and `returns` are | `server/start.test.ts` |

The defects of the third round, both in the tax files, are closed on this revision.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
