# Open defects

25 December 2026, `build/platform` f8a41c5, synthetic data on a local D1 engine. Every defect was seen in both countries.

| No. | Check | What happens | Expected | Test |
|---|---|---|---|---|
| 39 | R093.1 | With more than 1,000 customers called Siti, the full name "Siti Ai" finds nobody. The search looks up only the longest word and stops after 1,000 profiles, before it looks at the other words and the store. For the same reason, an adviser whose store served one Siti does not find that customer. The page asks for more of the name, which does not help when the name is short | A customer is found when the full name is typed, and an adviser finds the customers of their store | `server/names.test.ts`, "a common first name" |
| 40 | R093.1 | Some names are found only when typed exactly as stored: "Élodie" is not found with "élodie", and "José" not when the accent is stored as a separate sign, as some devices do. After a tab or a fixed space, the next word of a name is not found at all | Capitals, both ways to store an accent, and any kind of space make no difference | `server/names.test.ts`, "however it is written" |
| 41 | R048.1 | While the web shop of a country is closed, its home, collection, sets and journal pages tell search engines to list them (index,follow), and a journal piece carries no instruction. The page itself says noindex once it runs, and the site map leaves the country out | The pages of a closed country say noindex from the start | `server/previews.test.ts`, "a country whose shop is closed" |
| 42 | R060.2 | A bank line is known by its account and reference only. A second line with the same reference but another day and amount is dropped, and the answer does not say so. Banks often write the same words on every monthly fee, so the second fee would never reach the books | A different line is kept, or finance is told that it was left out. The same line loaded twice still counts once | `server/bankcharge.test.ts`, "two charges with the same reference" |

Passed, in both countries:

- A store finds only the customers it served. Warehouse, finance, buyers and the other seller find nobody.
- A renamed customer is found under the new name only. An erased customer is found under no name or code, also when two profiles had been joined, and no part of the name is left in the search data.
- Quotes, backslashes, percent signs, Chinese names and very long questions are safe and find the right customer.
- A product that is a draft, withdrawn, on hold, or without a price or product file has no preview and no line in the site map, in any language. The other country keeps its own.
- A preview uses no picture whose rights ended, and shows no journal piece before its day or in the wrong country. Odd addresses are answered as unknown pages.
- Only finance of the whole company books a bank charge, with a reason and the exact amount. Money that came in cannot be booked as a charge. The reason and the person are kept.
- A charge is counted once when it is loaded again, sent twice, or booked by two people at the same moment.

Not proven by any test here: live marketplace accounts, payment providers, carriers, a real device, the deployed Cloudflare account and its own timing, and whether the tax offices accept these files. The marketplace checks use stand-in sellers. A pass here is not legal, tax, payment, seller or independent security approval.
