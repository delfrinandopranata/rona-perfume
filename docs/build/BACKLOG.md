# Delivery register

Each module owns four independently verifiable requirements. The owner is a business reviewer. Build in dependency order within the wave. Read [the plan](../../PLAN.md) before starting.

## Wave 0 · Foundation

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M01 · Operating entities and markets](../modules/M01.md) | R001–R004 | Owner | — |
| [M02 · Identity, access and evidence](../modules/M02.md) | R005–R008 | Security lead | M01 |
| [M03 · Design, language and accessibility](../modules/M03.md) | R009–R012 | Design lead | M01 |
| [M04 · Free hosting and operational continuity](../modules/M04.md) | R013–R016 | Technical lead | M01, M02 |

## Wave 1 · Product and supply

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M05 · Fragrance master and variants](../modules/M05.md) | R017–R020 | Merchandiser | M01, M03 |
| [M06 · Rona product development](../modules/M06.md) | R021–R024 | Product lead | M05, M02 |
| [M07 · Partner brands and sourcing](../modules/M07.md) | R025–R028 | Buyer | M05, M02 |
| [M08 · Product compliance and release](../modules/M08.md) | R029–R032 | Market compliance reviewer | M06, M07 |
| [M09 · Batch inventory and replenishment](../modules/M09.md) | R033–R036 | Stock controller | M05, M08 |
| [M10 · Samples, testers and discovery sets](../modules/M10.md) | R037–R040 | Retail lead | M09 |
| [M11 · Price books, campaigns and tax](../modules/M11.md) | R041–R044 | Finance lead | M05, M08 |

## Wave 2 · Direct retail

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M12 · Storefront and scent discovery](../modules/M12.md) | R045–R048 | Ecommerce lead | M03, M05, M08, M11 |
| [M13 · Checkout and shared order management](../modules/M13.md) | R049–R052 | Commerce manager | M09, M11, M12 |
| [M14 · Store POS and shift control](../modules/M14.md) | R053–R056 | Store manager | M09, M11, M13 |
| [M15 · Payments and verification](../modules/M15.md) | R057–R060 | Treasury | M13 |
| [M16 · Packing, collection and shipping](../modules/M16.md) | R061–R064 | Fulfilment lead | M08, M13, M15 |

## Wave 3 · Connected retail

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M17 · Marketplace control centre](../modules/M17.md) | R065–R068 | Marketplace lead | M09, M13, M15, M16 |
| [M18 · Shopee connector](../modules/M18.md) | R069–R072 | Shopee operator | M17 |
| [M19 · Lazada connector](../modules/M19.md) | R073–R076 | Lazada operator | M17 |
| [M20 · Tokopedia and TikTok Shop](../modules/M20.md) | R077–R080 | Indonesia channel lead | M17 |
| [M21 · Blibli connector](../modules/M21.md) | R081–R084 | Indonesia marketplace lead | M17 |
| [M22 · Marketplace payouts and margin](../modules/M22.md) | R085–R088 | Controller | M18, M19, M20, M21 |

## Wave 4 · Service and finance

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M23 · Returns, complaints and safety](../modules/M23.md) | R089–R092 | Safety lead | M09, M13, M16, M17 |
| [M24 · Customer relationships and consent](../modules/M24.md) | R093–R096 | Client care lead | M02, M13, M23 |
| [M25 · Loyalty, gifting and replenishment](../modules/M25.md) | R097–R100 | Retention lead | M10, M24 |
| [M26 · Refill and boutique appointments](../modules/M26.md) | R101–R104 | Boutique manager | M08, M09, M24 |
| [M27 · Wholesale and corporate orders](../modules/M27.md) | R105–R108 | B2B lead | M07, M11, M16 |
| [M28 · Finance, accounting and reporting](../modules/M28.md) | R109–R112 | Finance director | M15, M22, M23 |

## Wave 5 · Growth and launch

| Module | IDs | Reviewer | Requires |
|---|---|---|---|
| [M29 · Content, community and expansion](../modules/M29.md) | R113–R116 | Brand lead | M05, M08, M24 |
| [M30 · Administration, migration and launch](../modules/M30.md) | R117–R120 | Operations director | M04, M22, M23, M28, M29 |
