# Show the returning shopper on a phone

This plays a shopper who comes back on a phone, in Indonesia and Malaysia, and saves pictures of what they see. Every person, product, price and order is made up. It runs on your computer against a database that is thrown away, and sends nothing to a marketplace or to the test site.

You need Node.js 24, a copy of this repository and Chromium for Playwright.

## Run it

```sh
npm ci
npm run platform:build
SHOTS=/tmp/return node --test platform/tests/shop-return.test.ts
```

It takes about three minutes. The pictures are then in `/tmp/return`, or in the folder that you name. Without `SHOTS` it checks the same things and saves no pictures.

## What it plays

Each story runs in Indonesian with rupiah, and in Malay and English with ringgit, on a screen of 390 by 844.

| Story | What has to be true | Picture |
| --- | --- | --- |
| Choose a sample, then a full size | Each shows the price and stock that the shop's database holds for that country | none |
| Come back when two samples are left | The bag says that few are left | `bag-low` |
| Come back when the samples are gone | The bag says so, stops the checkout and changes to the full size with one press | `bag-none` |
| The size sells out while the order is sent | No order is made. The size is named, and the other size makes exactly one order | `sold-out` |
| The store that was chosen closes | An open store takes its place, at checkout and on the next visit, and the shop says which | `store-closed` |
| The answer to an order is lost, and the page is reloaded | No second order can be sent, and the first one is found | `no-answer` |
| The order arrives only after the reload | The page waits for it, and there is one order | none |
| The order never arrives | The button is free again after 15 seconds at most, and the next press makes one order | none |

A picture's name starts with the country and language, such as `my-en-sold-out.png`.

## Try it by hand

1. Run `npm run platform:dev -- --dist` and open `http://localhost:5173/my/en/scent/sela` in a narrow window.
2. Choose the 2 ml vial, add it to the bag and go to the checkout.
3. In the developer tools, block requests to `/shop/order`, and press the order button. The page says that it does not know whether the order arrived.
4. Reload the page. The order button stays off while the page looks for the order.

## What it does not show

- Safari, a real phone or a real screen reader.
- Real goods. [What a real catalogue needs](../reference/catalogue.md) lists what is missing for that.
- A closed tab. An order without an answer is remembered only in its tab, unless the customer ticked that this device may remember it. Someone who closes the tab and orders again can still order twice.
