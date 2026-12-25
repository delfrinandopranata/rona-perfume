# Open defects

25 December 2026, `build/platform` e621ab2, synthetic data on a local D1 engine.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 32 | R008.4 | Both countries. Someone downloads the bookkeeping of an old month while records of that month move to the second database. The download reads the second database first and the main one after it. Records that move in between are in neither part, so lines are missing and nothing says so: 81 of 579 in Indonesia, 80 of 576 in Malaysia. It needs the archive, which is switched off today | Every line is in the file once, or the download says that it has to be started again | `server/oldmonth.test.ts` |

No other open defect is known on this revision. The archive side of number 29 is closed.

Passed on this revision, in both countries:

- A change that was answered as not saved is refused when it arrives later, also after a clean-up two hours later. Ten kinds of staff change were tried, each stopped just before writing, and nine of them also at the start. Nothing of them was left in any table except the closed key. All but one could then be done with a new key. The exception is a second refund request, whose money was already claimed.
- Colleagues and the other seller learn nothing about someone's change and cannot stop it. The question needs a session, the right site and a known action.
- A month stays while its tax file is a draft, approved, waiting, rejected or retired, belongs to another month or seller, is an internal paper or covers one sale, or while a correction is open. It leaves once the file is accepted. The product refuses to save the form of the other country.
- The monthly downloads of orders and bookkeeping hold every line once before, half way through and after a move, with more than 1,000 orders on one day.
- A buyer cannot get a price for a carrier that does not fit the bag, is not approved or accepted, is for returns, belongs to the other country or does not exist. A stopped carrier leaves the list at once and an earlier price for it cannot be ordered. The checkout page sends no order for a refused carrier, and none on the price of the earlier choice.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
