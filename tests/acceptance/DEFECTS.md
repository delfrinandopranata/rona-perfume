# Open defects

24 December 2026, synthetic data on a local D1 engine. Tested on `build/platform` 2277413 with txm798 422ca65, q46xhc f3ad3c0 and oy8tgp 758b49a merged locally.

| Check | What happens | Expected | Test |
|---|---|---|---|
| R002.1, R002.3 | `switch.set` accepts a hold on a channel that does not exist, such as `shoppee`. Nothing is stopped | The hold is refused | `server/handover.test.ts` |
| R036.1 | A second count with the book figure removes a waiting shortage from the manager's list | The shortage stays until a manager decides | `server/counter.test.ts` |
| R106.3 | A trade quote shows no tax, and there are no tier prices | Both are shown | `server/wording.test.ts` |
| R115.3 | No read gives a campaign's margin after returns | One does | `server/wording.test.ts` |

R026.3, R028.2 and R099.3 still fail on `build/platform` 2277413. They pass on the branches above that have not been merged into it yet.

## To merge by hand

`platform/server/commands/sales.ts` (imports), `platform/web/src/staff/store/Till.tsx` and `platform/web/src/staff/office/acts.ts` conflict between those branches. R099.3 fails if the gift value button is lost from `Till.tsx`.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, and the deployed Cloudflare account. The marketplace checks use stand-in sellers. A pass here is not legal, payment, seller or independent security approval.
