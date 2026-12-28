# What a real catalogue needs

The goods in the test shop are examples. This page lists what must exist before one size of one scent can be sold in the web shop. The list follows the code: `RELEASED` in `platform/server/policy.ts`, `build` in `platform/server/public.ts` and the record kinds in `platform/server/kinds.ts`. If something is missing, the shop leaves the product out and gives no reason to customers. Staff see most reasons on the product's page.

Indonesia and Malaysia are separate companies here. Everything below is needed in each country, unless it says otherwise.

## Needed before a size shows in the shop

| What | Details | Who approves |
| --- | --- | --- |
| Company and web shop | An active company for the country, with its web shop open | A second person opens the shop |
| Scent | Published, with its house, family and strength | Marketing, safety or owner |
| Texts | Opening, heart, dry-down, story and warning in Indonesian, Malay and English. All three languages must be there | |
| Size | An active product for each size. A sample is a `vial`, a full size is a `bottle` or, from a partner, `partner` | |
| Product file, Indonesia | `dossier.ID`: responsible company, BPOM number, pack, artwork, claims, halal state, evidence, legal basis and end date. One for each size | Safety or owner |
| Product file, Malaysia | `dossier.MY`: notification holder, notification number, where the information file is kept, label, claims, contact, halal state, evidence, legal basis and end date. One for each size | Safety or owner |
| Price | An approved price that has started, in rupiah for Indonesia and in ringgit for Malaysia. It must hold for every store, and for every channel or the web shop. One for each size | Finance, manager or owner. Close to cost, a second person |
| Supplier, partner brands only | `supplier`: legal name, contact, evidence and end date, with this country and the web shop among its rights | Owner or finance |
| No stop | No recall or stop on the product, its house, the web shop or sales | |

A file that ended counts as missing.

## Needed before it can be ordered

| What | Details |
| --- | --- |
| Store | An active store with its time zone. Pickup and stock belong to a store |
| Stock | Counted units in a released lot in that store. The lot's end date must be more than 30 days away |
| Free units | More than what is set aside for marketplaces plus the safety margin. The shop says "few left" at one or two |

## Needed for part of the shop

| What | Without it |
| --- | --- |
| Picture (`media`): file, rights owner, countries, channels, and a description in three languages | The scent page shows no photograph of it |
| Claims (`claim`): text in three languages with evidence | The claim is not shown |
| Carrier (`lane`): contract, dangerous goods class, largest bottle, fee and accepted by the carrier | Customers can only collect in a store |

## Still open

None of these exist for real goods yet in this repository: product files, prices, supplier rights, pictures, texts, carriers and stock. The owner has to supply them. Whether a file is enough under the law of a country is for a qualified person to decide, not for this page.

[Starting a real company](../build/HANDOFF.md#starting-a-real-company) says in which order staff enter them.
