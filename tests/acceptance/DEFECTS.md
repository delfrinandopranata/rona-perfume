# Open defects

25 December 2026, `build/platform` 7eca339, synthetic data on a local D1 engine. Both were found in Indonesia and Malaysia.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 25 | R002.1 | A visitor starts to load the shop's product list while no finished copy is stored. Staff stop a product before the copy is saved. The old copy is saved after the stop and shows the product for up to ten minutes. `UPDATE shop_page ... WHERE body<>''` finds no copy to mark. The same happens shortly after another change, because the mark then leaves an empty copy. An order for the product is still refused | The change is marked even when no copy is stored, so the old list is not kept | `server/oldlist.test.ts` |
| 26 | R089.1 | Goods sold by one store and taken back by another wait in the second store's quarantine. Its manager does not see them on the returns page or the start page, because both go by the store that sold them. The selling store cannot finish the return (`RETURN_LOCATION`) | The store that holds the goods sees the return and can finish it | `server/anystore.test.ts` |

Number 24 of the sixth round is no defect: customers may bring goods back to any store. Numbers 20 to 23 are closed on this revision.

Passed on this revision with an old product list, in both countries: a product recalled, held, held for the website or held with its batch cannot be quoted or ordered, also on a quote from before. A new price is quoted before it is paid. The last bottle is sold once.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
