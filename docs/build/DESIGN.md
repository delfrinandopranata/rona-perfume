# Rona design and asset guide

Rona’s launch concept pairs dark red lacquer with pale paper and amber glass. The original campaign image illustrates a fictional collection. Its packaging is a concept and carries no claim of registration, ingredients, safety or stock. Replace fictional partner names and sample values with authorised material before real launch. Preserve the public demo label until then.

| Token | Value | Use |
|---|---|---|
| Paper / surface | #FBF7F0 / #FFFEFA | Storefront and reading surface |
| Ink / secondary | #302621 / #695045 | Body and supporting copy |
| Wine | #581923 | Primary action, focus on brand, display text |
| Line | #D9C7B5 | Decorative separation. Provide stronger control boundaries where required. |
| Focus | #0A6F89 | Visible outline with spacing. Check against every adjacent surface. |
| Display | Cormorant Garamond 700 | Editorial headlines, never dense figures |
| Body | DM Sans 400 and 700 | Navigation, forms, metrics and amounts |

The [campaign](../../app/assets/rona-campaign.png) is generated concept art. The [monogram](../../app/assets/mark.svg) is a custom vector. Its exported icons support the manifest. Retain the [Cormorant](../../app/assets/fonts/cormorant-garamond-LICENSE.txt) and [DM Sans](../../app/assets/fonts/dm-sans-LICENSE.txt) licence files. The brand and fragrance names require naming and trademark checks before commercial use.

## Customer journey

Make the collection, sample sizes, bottle prices and fulfilment availability easy to compare. Use a single large image at entry, readable note descriptions and a text label in addition to every colour band. Offer filters by family, brand, format, budget and availability. A product page separates scent impression from approved disclosures. Explain what the customer gets, the full price and what happens after a sample purchase. Offer an accessible guest checkout and a prominent order lookup without exposing identifiable order data to guessable links.

## Store and operator journey

Use a compact desktop sidebar with Home, Sell, Stock, Channels, Customers, Finance and Settings. Inside Channels use one shop switcher and tabs for overview, listings, orders, settlements and exceptions. The first screen should answer which promises might fail today. Use an exception table with owner, affected quantity, last successful check, safe next action and a history drawer. A customer-facing till display hides margin, supplier terms and staff identity. A store manager can see cash variance without viewing sensitive complaints.

Map buttons, labelled inputs, dialogs, comboboxes, sheets, tabs, tables, status messages and confirmation alerts to versioned shadcn/ui primitives. Preserve keyboard navigation, focus return and server error messages. Require a reason and exact object preview for releases and reversals. Never use a toast alone for a durable failure. Include empty, busy, stale, partial, blocked, retry and restored states. Keep key targets at least 44 CSS pixels where practical. Review [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/) with automated and manual checks.

| Intent | Indonesia | Malaysia | English |
|---|---|---|---|
| Add | Tambah ke tas | Tambah ke beg | Add to bag |
| Collect | Ambil di toko | Ambil di kedai | Collect in store |
| Stock hold | Stok ditahan | Stok ditahan | Stock on hold |
| Payment review | Pembayaran sedang diperiksa | Bayaran sedang disemak | Payment under review |
| Connection lost | Stok belum dapat dikonfirmasi | Stok belum dapat disahkan | Stock is unconfirmed |

Test 320, 390, 768, 1024 and 1440 CSS-pixel widths with text expansion and 200% zoom. On smaller screens use one active task per view with the total and next action visible above the keyboard. Keep the market independent of language. Confirm all translations and legal copy with local reviewers. Verify receipt print widths, scanner input, captions, reduced motion, VoiceOver and TalkBack.
