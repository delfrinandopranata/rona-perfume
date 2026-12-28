# Rona public roadmap

<!-- Written by `npm run roadmap` from specs/status.json. Do not edit by hand. -->

What Rona can do, what comes next and what it waits for. The layout follows [GitHub’s public roadmap](https://github.com/github/roadmap).

## Guide to the roadmap

Every item is one of the 120 requirements in [the delivery register](docs/build/BACKLOG.md). It stands in one stage:

- **Up next:** Built and tested on made-up data. One step outside the software is left.
- **Exploring:** Under consideration or in design. No time is set.
- **Shipped:** Delivered. The [changelog](CHANGELOG.md) says what changed in each version.
- **Paused:** On hold until something outside the project arrives.

### Release phases

- **Preview:** works on the public test site with made-up products, people and money. Nothing can be bought.
- **General availability:** a real company sells with it.

Every item is in preview today. None is generally available.

## Up next

30 of 120 items.

| Items | What is left |
|---|---|
| R011 Accessible transactions | A person has to repeat checkout with a screen reader. Next: test the storefront with VoiceOver on an iPhone and TalkBack on an Android phone. |
| R029 Indonesia dossier | No real BPOM notification has been entered. Next: the regulatory owner files each product dossier with its notification number. |
| R030 Malaysia dossier | No real NPRA notification has been entered. Next: the Malaysian notification holder files each product dossier. |
| R043 Tax review | No tax adviser has approved the rates. Next: finance enters each rule with the written advice as evidence. |
| R044 Profit preview | Marketplace and payment fees are samples. Next: finance enters the fees from the signed agreements. |
| R055 Receipts and exchange | Not tried on a receipt printer. Next: print one sale and one exchange on the store printer. |
| R057 Local payment routes | No merchant account is connected. Next: finance enters the QRIS, DuitNow and bank details from the signed agreements. |
| R060 Reconciliation | No real provider report has been reconciled. Next: import the first provider report after the merchant accounts open. |
| R061 Lane eligibility | No carrier has confirmed that it accepts perfume. Next: get written acceptance for each lane and enter it as evidence. |
| R065 Connections<br>R067 Shared allocation<br>R068 Sync supervision<br>R070 Catalogue alignment<br>R071 Order intake<br>R072 Shipment and earnings<br>R074 Offer mapping<br>R075 Item-level fulfilment<br>R076 Finance import<br>R078 Migration reconciliation<br>R079 Storefront reporting<br>R080 Unified stock<br>R082 Pickup point mapping<br>R083 Order revisions<br>R084 Settlement review<br>R085 Import statements<br>R086 Gross-to-net bridge<br>R087 Bank clearance | Tested with made-up vendor answers only. Next: the owner opens seller API access with [the seller access guide](docs/commerce/SELLER_ACCESS.md) and runs the connection test, starting in read mode. |
| R103 Custody and yield | No refill has been made at a counter. Next: one supervised refill with the measuring equipment in the store. |
| R110 Local filings | No tax portal has accepted an export. Next: finance checks the CoreTax and MyInvois templates against the current official ones. |
| R118 Staff enablement | No new member of staff has done the practice. Next: one cashier in each country completes it without help. |

## Exploring

0 of 120 items.

## Shipped

86 of 120 items.

| Area | Items |
|---|---|
| [Operating entities and markets](docs/modules/M01.md) | R001 Market assignment<br>R002 Launch switches<br>R003 Identity of record<br>R004 Operations console |
| [Identity, access and evidence](docs/modules/M02.md) | R005 Staff enrolment<br>R006 Least privilege<br>R007 Dual control<br>R008 Audit trail |
| [Design, language and accessibility](docs/modules/M03.md) | R009 Responsive shell<br>R010 Three languages<br>R012 Installable web app |
| [Free hosting and operational continuity](docs/modules/M04.md) | R013 Account inventory<br>R014 Degradation<br>R015 Recovery copy<br>R016 Safe rollout |
| [Fragrance master and variants](docs/modules/M05.md) | R017 Scent profile<br>R018 Sellable variants<br>R019 Business model<br>R020 Media and rights |
| [Rona product development](docs/modules/M06.md) | R021 Development brief<br>R022 Confidential specifications<br>R023 Components and costing<br>R024 Release dossier |
| [Partner brands and sourcing](docs/modules/M07.md) | R025 Supplier qualification<br>R026 Purchase orders<br>R027 Authenticity review<br>R028 Consignment |
| [Product compliance and release](docs/modules/M08.md) | R031 Claims workflow<br>R032 Renewals and holds |
| [Batch inventory and replenishment](docs/modules/M09.md) | R033 Receiving<br>R034 Movement ledger<br>R035 Picking rules<br>R036 Counts and reorder |
| [Samples, testers and discovery sets](docs/modules/M10.md) | R037 Kit building<br>R038 Sample bar<br>R039 Tester lifecycle<br>R040 Discovery credit |
| [Price books, campaigns and tax](docs/modules/M11.md) | R041 Market prices<br>R042 Promotion engine |
| [Storefront and scent discovery](docs/modules/M12.md) | R045 Discovery quiz<br>R046 Comparison and journal<br>R047 Product detail<br>R048 Search and discovery |
| [Checkout and shared order management](docs/modules/M13.md) | R049 Market basket<br>R050 Place order<br>R051 Fulfilment choices<br>R052 Lifecycle |
| [Store POS and shift control](docs/modules/M14.md) | R053 Open and scan<br>R054 Counter sale<br>R056 Shift closing |
| [Payments and verification](docs/modules/M15.md) | R058 Payment matching<br>R059 Refund processing |
| [Packing, collection and shipping](docs/modules/M16.md) | R062 Pick and pack<br>R063 Collection<br>R064 Tracking and claims |
| [Marketplace control centre](docs/modules/M17.md) | R066 Canonical import |
| [Marketplace payouts and margin](docs/modules/M22.md) | R088 Contribution analysis |
| [Returns, complaints and safety](docs/modules/M23.md) | R089 Return triage<br>R090 Adverse reports<br>R091 Recall execution<br>R092 Final disposition |
| [Customer relationships and consent](docs/modules/M24.md) | R093 Customer profiles<br>R094 Privacy choices<br>R095 Care inbox<br>R096 Data rights |
| [Loyalty, gifting and replenishment](docs/modules/M25.md) | R097 Membership wallet<br>R098 Sample conversion<br>R099 Gifting<br>R100 Replenishment |
| [Refill and boutique appointments](docs/modules/M26.md) | R101 Booking<br>R102 Refill eligibility<br>R104 Personalisation |
| [Wholesale and corporate orders](docs/modules/M27.md) | R105 Trade qualification<br>R106 Quoting<br>R107 Seasonal campaigns<br>R108 Bulk dispatch |
| [Finance, accounting and reporting](docs/modules/M28.md) | R109 Double entry<br>R111 Performance dashboard<br>R112 Close and reopen |
| [Content, community and expansion](docs/modules/M29.md) | R113 Rona journal<br>R114 Creator programme<br>R115 Campaign measurement<br>R116 New channels |
| [Administration, migration and launch](docs/modules/M30.md) | R117 Data onboarding<br>R119 Release control<br>R120 Post-launch operations |

## Paused

4 of 120 items.

| Items | What is left |
|---|---|
| R069 Seller access | No Shopee app or seller grant exists for either country. Next: the owner follows [the seller access guide](docs/commerce/SELLER_ACCESS.md), then runs the connection test per shop. |
| R073 Regional credentials | No Lazada app or seller grant exists for either country. Next: the owner follows [the seller access guide](docs/commerce/SELLER_ACCESS.md), then runs the connection test per shop. |
| R077 Connection discovery | No TikTok Shop / Tokopedia app or seller grant exists for either country. Next: the owner follows [the seller access guide](docs/commerce/SELLER_ACCESS.md), then runs the connection test per shop. |
| R081 Registration | No Blibli API client or seller key exists. Next: the owner follows [the seller access guide](docs/commerce/SELLER_ACCESS.md), then runs the connection test per shop. |

## Feedback

Open an [issue](https://github.com/delfrinandopranata/rona-perfume/issues) and name the item, for example R011. Leave out personal data, because issues are public.

## Disclaimer

This roadmap describes plans, not promises. Items and their order can change without notice, and no date is given for any of them. Do not base a purchase on it.
