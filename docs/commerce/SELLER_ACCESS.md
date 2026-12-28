# Accounts, approvals and credentials the owner supplies

Nothing here can be created by the build. The seller signs in and accepts each vendor's terms in person. Conditions were read on the vendors' pages on 24 December 2026 ([sources](VENDOR_APIS.md)), and each vendor decides at review.

Put app keys only in Cloudflare Worker secrets, with `npx wrangler secret put NAME`. Never put them in chat, Git or a document. Shop sign-ins happen on the vendor's page and are stored encrypted. Replace `https://RONA` with the public address of the site.

## Accounts by country

| Marketplace | Indonesia | Malaysia |
|---|---|---|
| Shopee | Seller account that is Mall or Managed, or has 30 orders in the last 30 days | Separate seller account that is Mall, a registered business, or has 1 order in the last 12 months |
| Lazada | Seller account for Indonesia | Separate seller account for Malaysia |
| Tokopedia | Runs on the same TikTok Shop account, called "Tokopedia & Shop" | Not available |
| TikTok Shop | Seller account that passed the business check | Separate seller account that passed the business check |
| Blibli | Seller account. An individual needs 80 orders in total and 50 active products | Not available |

## Shopee, one app for both countries

1. Register at [open.shopee.com](https://open.shopee.com/) as a Shopee Seller and verify with the seller login. Review takes about 3 working days, or 7 in Indonesia.
2. Create an app of type "Seller In House System". When asked for IP addresses, choose "unavailable" and state that the site runs on Cloudflare Workers.
3. Set the redirect address to `https://RONA/api/v1/oauth/shopee` and the push address to `https://RONA/api/v1/push/shopee`.
4. Test with the test keys first, then ask for Go Live. That review takes about 24 hours.
5. Secrets: `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY`. While testing also set `SHOPEE_SANDBOX` to `1`.
6. For each shop, give its shop ID and sign in once from Marketplace shops. Repeat at least every 365 days.

## Lazada, one app for both countries

1. Register at [open.lazada.com](https://open.lazada.com/) with the role "Enterprise/Individual Self-Developed".
2. Create an app with the callback `https://RONA/api/v1/oauth/lazada`. It has to match exactly.
3. Add each seller to the app's whitelist, with its country and seller short code. The seller enters their own login there.
4. Secrets: `LAZADA_APP_KEY`, `LAZADA_APP_SECRET`.
5. For each country, give the seller ID or short code and sign in once from Marketplace shops. Repeat before 180 days pass.

## TikTok Shop and Tokopedia

1. Register at [partner.tiktokshop.com](https://partner.tiktokshop.com/) as a Seller Developer, with the business documents. A local Indonesian or Malaysian seller with one seller record goes through the normal review. Others need approval through an account manager.
2. Create a Custom App and ask for the order, product, inventory, finance, fulfilment, return and refund, and shop authorisation scopes. Packing, labels, prices and returns stay refused without theirs.
3. Set the redirect address to `https://RONA/api/v1/oauth/tiktok` and the notification address to `https://RONA/api/v1/push/tiktok`.
4. Pass the review and publish the app.
5. Secrets: `TIKTOK_APP_KEY`, `TIKTOK_APP_SECRET`, `TIKTOK_SERVICE_ID`. If the countries end up with two apps, add `_ID` and `_MY` to each name.
6. For each shop, give its shop ID and sign in once from Marketplace shops. In Indonesia add both Tokopedia and TikTok Shop with the same shop ID.
7. If an old Tokopedia API account exists, give its organisation ID so that it can be linked.

## Blibli, Indonesia only

1. Register an API client at [seller-api.blibli.com](https://seller-api.blibli.com/) with the seller code and the registered email. Blibli reviews it.
2. Create the API seller key in the seller centre. Leave the Signature Key unset.
3. Secrets: `BLIBLI_CLIENT_ID`, `BLIBLI_CLIENT_KEY`, `BLIBLI_SELLER_KEY`, `BLIBLI_USERNAME`.
4. Give the store code and the pickup point code of every item.

## Then, for every shop

1. Marketplace shops shows one next step per shop. The names of missing keys are under For your technical contact.
2. The owner approves the contract evidence: which vendor document applies, its date and the allowed operations.
3. Press Check the shop now. The shop and country have to match.
4. Press Read orders directly, then Compare with files. Reading reserves nothing.
5. The owner approves the limited mode. Only then do orders reserve stock and quantities reach the shop.
6. Packing, labels, prices, names and reading returns are separate permissions. Name each one in the contract evidence, then tick it when changing how the shop runs. Start with one order, one parcel and one item, and compare it with the seller centre.

Until then every shop works with files. The product list, the orders and the payout report load as the seller centre gives them, in CSV or .xlsx: Marketplace shops, Listings and Orders, then Settlement. The first real file of each kind is still to be tried.
