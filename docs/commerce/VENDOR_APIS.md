# Marketplace API facts

Read on the vendors' own pages on 24 December 2026, in a normal browser without signing in. No live or sandbox call has been made to any vendor. Read the pages again before the first live connection, because vendors change them without notice.

"Example" means that our code reproduces a signature that the vendor publishes with its input. "Page" means that the code follows the vendor's description and nothing has confirmed it yet.

## What each claim rests on

| Vendor | Request signature | Notification signature | Orders, stock and payouts |
|---|---|---|---|
| Shopee ID, MY | Page. **Unproven** until a sandbox or live call succeeds, because no worked example was found | Page. **Unproven** | Page |
| Lazada ID, MY | Example | Page | Page. Fee numbers come from a stored copy of the old seller guide, so a fee is classified only when its number and Lazada's own name in the row agree |
| TikTok Shop ID, MY and Tokopedia | Example | Example | Page |
| Blibli ID | None needed. Basic authentication plus seller key | Not built. The method is shown only as a picture | Page |

The tests are in `platform/tests/vendors.test.ts`. Vendor answers in all other tests are made up.

## Shopee

Pages: [account registration](https://open.shopee.com/developer-guide/12), [app management](https://open.shopee.com/developer-guide/14), [API calls and signature](https://open.shopee.com/developer-guide/16), [push notifications](https://open.shopee.com/developer-guide/18), [authorisation](https://open.shopee.com/developer-guide/20), [sandbox](https://open.shopee.com/developer-guide/644), [push list](https://open.shopee.com/push-mechanism/5). Each call is described in the site's API reference under its own name, such as `v2.order.get_order_detail`.

- Signature: hex HMAC-SHA256 with the partner key over partner id, path, time in seconds, then access token and shop id for shop calls.
- Access lasts 4 hours. A refresh token lasts 30 days and works once. A seller's authorisation lasts at most 365 days.
- A push is signed over the address, a vertical bar and the body. It needs a 2xx reply within 3 seconds. Shopee repeats it after 300, 1,800 and 10,800 seconds.
- One app can serve a seller's own shops in both countries. Each shop signs in separately.
- Calls used: shop info, order list and detail, item and model info, stock update, escrow list and detail.
- Held for a person: unknown states, returns, bundles without a separate price, stock in Shopee's warehouse, partial cancellations.

## Lazada

Pages: [open platform account](https://open.lazada.com/apps/doc/doc?nodeId=10533&docId=121098), [roles](https://open.lazada.com/apps/doc/doc?nodeId=10533&docId=108001), [create an app](https://open.lazada.com/apps/doc/doc?nodeId=10533&docId=108002), [seller authorisation](https://open.lazada.com/apps/doc/doc?nodeId=10533&docId=108260), [token creation](https://open.lazada.com/apps/doc/api?path=%2Fauth%2Ftoken%2Fcreate), [API reference](https://open.lazada.com/apps/doc/api).

- Signature: upper-case hex HMAC-SHA256 with the app secret over the path and every name and value in name order.
- Each country has its own API address and its own seller id. Sign-in is shared.
- Access lasts 7 days for a test app and 30 days online. Refresh lasts 30 and 180 days and is not extended by refreshing.
- A push must be answered in 500 milliseconds, and its address needs an OV or EV certificate. Cloudflare's free certificates are domain-validated, so Rona relies on polling.
- Payout lines are compared with the declared balance. When two payouts could match, Rona stops and asks for the report.

## TikTok Shop and Tokopedia

Pages: [signing](https://partner.tiktokshop.com/docv2/page/sign-your-api-request), [authorisation](https://partner.tiktokshop.com/docv2/page/authorization-overview-202407), [notifications](https://partner.tiktokshop.com/docv2/page/tts-webhooks-overview), [Indonesia: Tokopedia and Shop](https://partner.tiktokshop.com/docv2/page/id-market-tokopedia-shop-open-api-integration-one-pager), [Indonesian onboarding](https://partner.tiktokshop.com/docv2/page/tokopedia-shop-isv-seller-developer-onboarding), [seller developer onboarding](https://partner.tiktokshop.com/docv2/page/seller-developer-onboarding-onepager), [publish a custom app](https://partner.tiktokshop.com/docv2/page/publish-custom-app), [orders](https://partner.tiktokshop.com/docv2/page/get-order-list-202309), [order detail](https://partner.tiktokshop.com/docv2/page/get-order-detail-202507), [stock](https://partner.tiktokshop.com/docv2/page/update-inventory-202309), [statements](https://partner.tiktokshop.com/docv2/page/get-statements-202309), [statement lines](https://partner.tiktokshop.com/docv2/page/get-transactions-by-statement-202501).

- Signature: hex HMAC-SHA256 over the secret, path, sorted names and values, body and secret again.
- One Indonesian shop holds both storefronts. The order field `commerce_platform` tells Tokopedia from TikTok Shop. An order without a known value is held.
- Stock is one pool for both storefronts, so it is written once.
- Old Tokopedia orders and bills stay in the old Tokopedia API, which is not connected. Bring them in by file and use order aliases.
- Screens for Indonesia must name the pair "Tokopedia & Shop".

## Blibli

Pages: [registration](https://seller-api.blibli.com/docs/sections/20239/contents/21127?title=registration), [seller key](https://seller-api.blibli.com/docs/sections/20241/contents/21131), [order list](https://seller-api.blibli.com/docs/services/66/operations/orderListV2), [order detail](https://seller-api.blibli.com/docs/services/66/operations/orderDetailV2), [stock](https://seller-api.blibli.com/docs/services/66/operations/updateProductStockByExactValueV1), [pickup points of an item](https://seller-api.blibli.com/docs/services/66/operations/productVariantPickupPointListV1), [settlements](https://seller-api.blibli.com/docs/services/66/operations/settlementListV1).

- Indonesia only. Access uses a client id and key plus the store's API seller key. There is no sign-in page.
- Leave the optional Signature Key unset. With it set, Blibli expects a signature that Rona does not send.
- The order list allows 100 calls in 30 minutes and 50 rows a page.
- Every order line needs a pickup point that matches the listing.

## Not confirmed

- Any request against a sandbox or live shop.
- Shopee's request and push signatures.
- The full list of Lazada fee numbers on the current platform.
- Whether each account qualifies for API access. The vendor decides that at review.
- Vendor charges for API use inside each seller account.

## Packing, labels, prices, names and returns

Built from the pages below, read on 24 December 2026, and switched off. No sandbox or live call has been made. Made-up answers test each one in `platform/tests/vendor-actions.test.ts` and `platform/tests/channel-actions.test.ts`.

| | Shopee | Lazada | TikTok Shop and Tokopedia | Blibli |
|---|---|---|---|---|
| Arrange a parcel | `logistics.get_shipping_parameter`, `ship_order` | `/order/shipment/providers/get`, `/order/fulfill/pack` | `packages/{id}/handover_time_slots`, `packages/{id}/ship` (202309) | `getCombineShipping`, `createPackage` |
| Announce handover | Part of arranging | `/order/package/rts` | Part of arranging | `orders/regular/{package}/fulfill` |
| Read it back | `order.get_order_detail`, `get_package_detail` | `/order/items/get` | `packages/{id}` | `orders/packages/filter` |
| Label | `create_`, `get_` and `download_shipping_document` | `/order/package/document/get` | `packages/{id}/shipping_documents` | `orders/{package}/shippingLabel`, at most 5 a day |
| Price | `product.update_price` | `/product/price_quantity/update` | `products/{id}/prices/update` (202309) | `PUT products/{sku}` |
| Name | `product.update_item` | Left out | `products/{id}/partial_edit` (202509) | Left out |
| Returns, read only | `returns.get_return_list` | `/reverse/getreverseordersforseller` | `returns/search` (202610) | `getReturnedOrderSummary` |

How Rona uses them:

- Each operation is its own permission, named in the approved contract evidence and ticked by the owner. It works only in limited or monitored mode. Reading listings and returns also works in the reading modes.
- The shop is read before a parcel is arranged and again afterwards. A lost answer is read back, not sent again blindly. A refusal waits for a person.
- A cancelled order, a package that does not match the parcel, and an unknown state are never arranged.
- A label holds the buyer's address. It goes to the packer's screen and is not stored. Every request is recorded.
- A price or name needs a second person. A price is read back. An older request never overwrites a newer one.
- A return from a shop changes no stock and no money. A person opens it in Rona.

Left out, with the reason:

| Left out | Reason |
|---|---|
| Lazada item name | The page does not say whether the item's variants may be left out of the update, so a name change could alter them |
| Blibli item name | Blibli's product call changes the whole product, across all variants, and its read call allows 5 reads in 30 minutes per product |
| New listings, descriptions, pictures, categories and attributes | They need each category's required attributes and approved picture uploads. Requirements R070 and R074 ask for mapping and staged differences, which work without them |
| Splitting one order over several packages on Shopee and TikTok Shop | Parcels that do not match the shop's package go to a person |
| A seller's own carrier on Shopee and TikTok Shop, and carriers that ask for a sender name | They need the vendor's carrier list or details Rona does not hold |
| Blibli big products and store pickup | They use other calls, and bottles are regular products |
| Blibli orders that could share a package | Blibli charges for avoidable extra packages, so a person decides |
| Accepting or refusing a return, refunds and disputes | They move money |
| Lazada refund amounts | The page does not state the unit |
| Cancelling an order at the shop | It ends a buyer's order and can cost the seller. Do it in the seller centre. Rona reads the cancellation |
| Buyer messages and promotions | No requirement in M17 to M22 asks for them |

Not confirmed on any page that could be read: Shopee's full lists of package and return states. Rona knows the two package states that the pages name, plus the pickup time, and treats all others as unclear.

## Addresses the server calls

`partner.shopeemobile.com`, `openplatform.sandbox.test-stable.shopee.sg`, `api.lazada.co.id`, `api.lazada.com.my`, `auth.lazada.com`, `open-api.tiktokglobalshop.com`, `auth.tiktok-shops.com`, `api.blibli.com`. The seller's browser is also sent to `open.shopee.com`, `open.sandbox.test-stable.shopee.com` and `services.tiktokshop.com` to sign in.
