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

## Colour ground: each scent fills the screen

One idea carries the shop. A Rona scent stands on its own colour, with its name set very large behind its bottle. Home, product page and collection tile use the same picture, so a visitor recognises a scent by colour before reading it. Everything around it stays quiet.

`data-field` on an element sets the ground. Read colours through the variables, never by name: `--field` ground, `--on` text, `--word` the large name, `--btn` and `--btn-on` the action, `--ring` focus.

| `data-field` | Ground | Text | Name | Action |
|---|---|---|---|---|
| fresh | #E6C65C | #3A0F17 | #581923 | #581923 |
| floral | #DBA79A | #3A0F17 | #581923 | #581923 |
| woody | #3F1210 | #FBF7F0 | #E9B27A | #FBF7F0 |
| amber | #D08A3E | #2E0B11 | #43121A | #43121A |
| mixed | #581923 | #FBF7F0 | #E0A69B | #FBF7F0 |
| house | #F3EADF | #302621 | #581923 | #581923 |
| paper, or none | #FBF7F0 | #302621 | #581923 | #581923 |

- The colour follows the scent family, so a new scent works without new art. Partner brands always stand on `house` and never beside a Rona bottle. An ingredient picture appears only beside a scent whose notes name it.
- Where there is no Rona bottle to show, a `Spot` stands: a drop spreading on paper, opening outermost and dry-down in the middle, in the family's liquid tones. Families on Home and every partner scent use it.
- Type has three sizes: `title` for the page, `sub` (with `Section`) for its parts, and bold text for a label. Stock stands directly above the button it concerns.
- On Product the bar with the price and button appears only after the real button has gone off the top, up to 1024 pixels wide. It takes its place below the last content, so it covers no control at the end of the page.
- From 768 pixels a `Band`, Home and the product form use two columns.
- While checkout waits for a price, its summary already lists the bag. Only the amounts are missing, and nothing below moves.
- Keyboard and screen reader: the order of the page is the order that is seen, so Home swaps its two parts in the page itself (`useWide`), not only in its looks. When a control disappears or is switched off, `keepFocus` in `shop/shell.tsx` moves the focus to the nearest part that is left. A busy button refuses the press but keeps the focus. A message with an action stays for 30 seconds, waits while it is pointed at or focused, and closes with Escape. Price, stock after a change of store, and mistakes are read out.
- Large text: below 19rem wide (`tight:`, for example a 390 pixel phone with text at twice the size) spacing keeps its pixel size, large headings grow less and columns become one. Bars stay on screen only when it is at least 30rem high (`tall:`).
- Checkout shows the total above the form and again in the summary. It does not float.
- Touch: every link, option and button answers a press by dimming or, for buttons, by shrinking a little. With reduced motion buttons do not shrink.
- Motion: `--ease-pour` is cubic-bezier(.22, 1, .36, 1). The bottle is set down once on arrival, in one second. After that only the visitor's own choice moves anything: the next colour wipes across and its bottle slides in. Nothing plays by itself. Reduced motion shows the end state.
- Other shop pages open on a `Band`: sample sets on `mixed`, booking on `floral` with the bottles in a row. An opened gift takes the colour of the first scent inside, and up to three Rona items stand there as they are; a gift of partner scents alone stays on `house`. A journal piece opens on the colour of the scent it names, or the next one in turn, with that scent's vial. An order opens with its status on `mixed`, or on `house` when it came to nothing, and membership with its points. Asking for a key or a gift code is a paper `card` on a colour that fills the screen (`full`). An empty bag offers the three-vial set. The filled bag and checkout stay on paper, and each line carries a `Thumb` in its scent's colour.
- The finder stands whole on the colour of the closest scent. The questions are a paper `card`, and that scent stands beside them on a computer or below them on a phone, where a bar carries its name until it is in view. Before the first answer the three-vial set stands there. Scents that fit equally well are named, so the first is never presented as the only one. "No preference" is quiet, so only real answers stand out, and a disliked smell is struck through.
- A set's page shows exactly the scents its vials name, all of them on a phone too. A product sold in one size states it; only two or more sizes are a choice.
- Visit times stand under their day on the store's own clock, three days at first on a phone and five on a computer. What every time shares is said once above them. The chosen time is repeated above the booking button, and a booked visit is a ticket with its day, hour and store.
- Every shop page ends on the `woody` ground with the RONA name and two groups of links: before choosing and after ordering.
- Once there is an answer, the finder offers the vials of up to three closest scents in one press. When a ready-made set holds the same three for no more money, it offers the set. A scent with a disliked note is never among them. The answers stay in memory while the shop is open, so Back finds them, and are never stored.
- What a customer has chosen outlives a detour. Open tabs share one bag, the chosen store survives a reload, checkout keeps the way to receive the order and any code after a look at the bag, and a set in the making waits while a scent is read. The form itself (name, contact, address) is never stored on the device.
- After an order is handed over, reviews wait folded, one line for each scent, so the returns below stay in reach. A review that was sent stands as words, with its form folded behind it.
- Search answers the way people ask. Words for a person ("pria", "for women") never empty the list, a gift leads to the sets, a size is exact, and "murah" or "cheap" puts the lowest price first.
- Accessibility follows the checklist of the A11Y Project (https://www.a11yproject.com/checklist). `platform/tests/shop-browser.test.ts` asks every shop page about it. A form with more than one field lists its mistakes above itself, each as a link to its field (`Faults` in `shop/parts.tsx`). Whatever is pressed is at least 44 by 44, except a link inside a sentence.
- With the system's high contrast colours every ground is gone, so buttons get an outline and a chosen option a thicker one. A shop page on paper keeps its words in ink and leaves out what can only be pressed.
- An open order whose key is on the device follows its customer to the front page: a bar at the foot names its state and leads to it. It goes once the order is done or cancelled. Checkout and an open order both offer to remember the order on the device, with the warning about shared devices beside it; it is never chosen for the customer. Next the bar names a size that was sold out and is back, when the customer asked for that on this device. Then the same bar names a sample credit that can still be used. The order page of a received set asks which scent suited best and shows each bottle at the price the credit leaves, and checkout offers the credit in one press when a Rona bottle is in the bag. Nobody has to copy a code on the device that holds the key.
- Three vials that are also a ready-made set are offered as that set, on the sets page and in the bag, when it costs no more. The page says what both cost and that only the set gives a credit. Taking them one by one stays possible.
- The giver sends the gift code from the order page as a ready message. The code stands in its text, never in the address.
- A bag can be sent as a link that holds products and numbers only. Whoever opens it sees that bag on a page of its own, at today's prices and stock. It joins their own bag only when they say so, and one press undoes that.
- Below the header, a bag with something in it comes along at the top right, on every page but the bag and checkout. An empty bag stays in the header. The footer also leads to the collection and the finder.
- A cancelled order returns to the top of its page, where the new state stands.
- Search takes a whole sentence in any of the three languages: when it is worn, how strong it is, and words such as "parfum" or "untuk" that say nothing about a scent. A search with no match also leads to the finder. No search word promises how long a scent lasts.
- The collection opens on its scent families as colour fields. Everything else is a filter. A set has no family of its own there and is found under Format.
- Under the buying form a product page shows three lines from soft to strong, deep to bright and cool to warm, then the facts, and ends with the nearest scents and how they differ (`lib/near.ts`). The words come from the catalogue's own values, never from an opinion.
- Speed: React starts only once the first side's code is here, because it holds a page back for 0.3 seconds after showing a placeholder (`main.tsx`). `public/assets/early.js` draws the first scent's colour, name and bottle on Home and Product and asks for the catalogue, while the code is still loading. `shop/shell.tsx` takes that drawing off once the page's own bottle stands in the same place. Its classes, heights and the 172, 160 and 112 pixels above it must follow the header and the stage; a browser test compares both positions in three languages. It knows the three launch scents by name; add a new one there only if visitors often land on it. Its picture address and sizes must equal those of `Bottle`, or the picture loads twice; a browser test checks this. Checkout, orders, membership, booking, gifts, journal, compare, sample sets, finder and bag load their code after the first page stands.
- Finding the way: Back returns to the place that was read, also after a reload (`lib/router.tsx`). A saved scent puts a compare bar on the collection and the finder. When the chosen store lacks something, the page names the store that has it. Removing a product offers undo. An order shows its four steps, and its key comes before the summary on a phone.
- Mistakes show under the field when it is left, and disappear once corrected. A list at the top appears only after the order button is pressed. Enter in a code field checks the code and never places the order.
- An unpaid order tells how to pay in three numbered steps: the exact amount and where to, the order number to write with it, and the wait for the store. The amount, each destination and the number can be copied. The step that comes next says so, so it does not read as done. Promo and credit codes stay folded at checkout until someone has one.
- Checkout shows the accepted ways to deliver from the catalogue, before the first price. The quote has the last word on which of them the bag may use.
- A page that waits for an answer fills the screen with `Wait`, so nothing below it moves. `main` is never shorter than the screen for the same reason.
- A return starts as a request on the order page and arrives in the care inbox of the store that sold it. The wording never promises a refund. Goods, stock and money move only through the staff return and refund commands.
- Staff screens keep paper grounds. They may use a field colour to mark a scent, never for a state: good, warn and bad keep their own tones.
- The bottle, vial and ingredient pictures in `platform/web/public/assets/scent` are cut from or drawn for the campaign concept. They are illustrations, and their alternative text says so. Replace them with approved photographs before launch.
- Staff screens open with one focus: the figure that decides today's work, set large in DM Sans, with supporting figures small beside it (`Focus` in `platform/web/src/staff/office/parts.tsx`). It turns red only when something is wrong. A scent in a list carries a small round mark in its field colour, always beside its name (`Scent`). On a phone the first cell of a table row is the heading of its card.
- Month end is one road of five steps: tills and payments, marketplace payouts, bank, close, tax file. `MonthStep` (`platform/web/src/staff/finance/Path.tsx`) wraps every screen on it, marks where you are and keeps the next step at the foot of the window once a month is over. `/staff/month` lists what is open, first things first. A bank line left open does not stop the close.
- An action that needs a role for the whole company is not offered to a person limited to stores. `Limited` says why in its place.
- Method: one reference, one signature, reviewed by screenshot, after the MIT-licensed Motionsites-AI web builder guide. None of its code or media is in this repository.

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
