// Shopee Open Platform v2. Sources and check dates are in docs/commerce/VENDOR_APIS.md.
import type { At, ExtLine, ExtOrder, Grant, VendorTransport } from '../adapters.ts'
import { need, same } from '../core.ts'
import type { Market, Row } from '../core.ts'
import { absent, advance, balance, call, dayOf, dayStart, held, hmac, load, marketOf, minor, money, plain, refused, setting, window } from './shared.ts'

const DAY = 86400000, live = 'https://partner.shopeemobile.com', test = 'https://openplatform.sandbox.test-stable.shopee.sg'
const sandbox = (at: At, m: Market) => setting(at.env, 'SHOPEE_SANDBOX', m) === '1'
const base = (at: At, m: Market) => sandbox(at, m) ? test : live
/** hex HMAC-SHA256 of partner id, path, seconds, and for shop calls the access token and shop id. */
export const sign = (key: string, partner: string, path: string, at: number, access = '', shop = '') => hmac(key, partner + path + at + access + shop)
async function ask(at: At, m: Market, path: string, q: Record<string, string | number>, who: { access: string; shop: string } | null, body?: Row) {
  const partner = setting(at.env, 'SHOPEE_PARTNER_ID', m), ts = Math.floor(at.now / 1000), sig = await sign(setting(at.env, 'SHOPEE_PARTNER_KEY', m), partner, path, ts, who?.access, who?.shop)
  const s = new URLSearchParams({ partner_id: partner, timestamp: String(ts), sign: sig, ...(who ? { access_token: who.access, shop_id: who.shop } : {}), ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) })
  const r = await call(`${base(at, m)}${path}?${s}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {})
  if (r.status !== 200 || r.body?.error) refused(r.body?.error || r.status); return r.body
}
const grant = (b: Row, at: At, shop: string): Grant => { need(b.access_token && b.refresh_token && b.expire_in > 0, 'VENDOR_REFUSED'); return { access: b.access_token, refresh: b.refresh_token, accessUntil: at.now + b.expire_in * 1000, refreshUntil: at.now + 30 * DAY, ref: shop } }
async function as(at: At, c: Row) {
  const m = marketOf(c), h = await held(at, c, async g => grant(await ask(at, m, '/api/v2/auth/access_token/get', {}, null, { refresh_token: g.refresh, partner_id: Number(setting(at.env, 'SHOPEE_PARTNER_ID', m)), shop_id: Number(c.shop) }), at, c.shop))
  return (path: string, q: Record<string, string | number> = {}, body?: Row) => ask(at, m, path, q, { access: h.access, shop: c.shop }, body)
}
/** States on Shopee's order list page. Any other state is held for a person. */
const known = new Set(['READY_TO_SHIP', 'PROCESSED', 'SHIPPED', 'IN_CANCEL', 'COMPLETED', 'CANCELLED'])
/** Unpaid and invoice-pending orders are left with Shopee, which still holds that stock itself. */
const early = new Set(['UNPAID', 'INVOICE_PENDING'])
export function order(o: Row, m: Market): ExtOrder {
  const cancelled = o.order_status === 'CANCELLED', seen = new Set<string>(); let hold = !known.has(o.order_status) ? 'STATUS_UNKNOWN' : o.fulfillment_flag === 'fulfilled_by_shopee' ? 'PLATFORM_WAREHOUSE' : ''
  const lines = (o.item_list ?? []).map((i: Row): ExtLine => {
    const model = i.model_id ? plain(i.model_id) : '', line = [i.item_id, i.model_id || 0, i.order_item_id || 0, i.promotion_group_id || 0].join('.')
    if (seen.has(line)) hold ||= 'LINE_AMBIGUOUS'; seen.add(line); if (!cancelled && i.cancelled_qty) hold ||= 'PARTIAL_CANCEL'
    // Shopee sends 0 for lines inside a bundle deal, because that discount is not split by item.
    if (!cancelled && !Number(i.model_discounted_price)) hold ||= 'PRICE_MISSING'
    return { line, item: plain(i.item_id), variation: model, units: i.model_quantity_purchased, amount: minor(i.model_discounted_price, money(m)), revision: o.update_time, status: cancelled ? 'cancelled' : 'new', pickup: '', attribution: 'unknown', deadline: o.ship_by_date ? o.ship_by_date * 1000 : null }
  })
  if (o.region !== m) hold ||= 'MARKET_MISMATCH'
  return { ext: plain(o.order_sn), origin: 'shopee', currency: o.currency, lines, ...(hold ? { hold } : {}) }
}
const fields = 'item_list,fulfillment_flag'
async function detail(go: Awaited<ReturnType<typeof as>>, ids: string[]): Promise<Row[]> { return ids.length ? (await go('/api/v2/order/get_order_detail', { order_sn_list: ids.join(','), response_optional_fields: fields })).response.order_list : [] }
/** Follows Shopee's published escrow formula term by term. */
export function escrow(ext: string, released: number, payout: unknown, i: Row, m: Market) {
  const cur = money(m), v = (...k: string[]) => k.reduce((a, x) => a + (i[x] == null || i[x] === '' ? 0 : minor(i[x], cur)), 0), declared = minor(payout, cur)
  const line = (kind: string, amount: number) => ({ order: ext, line: '', kind, amount })
  return { ext: 'escrow.' + ext, day: dayOf(released * 1000, m), declared, lines: balance([
    line('item_gross', v('original_cost_of_goods_sold')), line('refund', v('seller_return_refund', 'shopee_discount') - v('original_shopee_discount')), line('seller_discount', -v('voucher_from_seller', 'seller_coin_cash_back')), line('buyer_shipping', v('buyer_paid_shipping_fee')),
    line('carrier_fee', v('shopee_shipping_rebate', 'shipping_fee_discount_from_3pl', 'rsf_seller_protection_fee_claim_amount') - v('actual_shipping_fee', 'reverse_shipping_fee', 'final_return_to_seller_shipping_fee', 'shipping_seller_protection_fee_amount', 'delivery_seller_protection_fee_premium_amount', 'shipping_fee_sst', 'reverse_shipping_fee_sst')),
    line('commission', -v('commission_fee')), line('service_fee', -v('service_fee', 'seller_transaction_fee', 'campaign_fee', 'seller_order_processing_fee')), line('affiliate_fee', -v('order_ams_commission_fee')), line('tax', -v('escrow_tax', 'withholding_tax', 'final_escrow_product_gst', 'sales_tax_on_lvg'))
  ], declared, ext) }
}
export const shopee: VendorTransport = {
  missing: (at, m) => absent(at.env, m, 'SHOPEE_PARTNER_ID', 'SHOPEE_PARTNER_KEY'),
  signIn(m, state, callback, at) { return (sandbox(at, m) ? 'https://open.sandbox.test-stable.shopee.com' : 'https://open.shopee.com') + '/auth?' + new URLSearchParams({ partner_id: setting(at.env, 'SHOPEE_PARTNER_ID', m), auth_type: 'seller', redirect_uri: callback, response_type: 'code', state }) },
  async exchange(id, p, at) {
    const c = await load(at, id), m = marketOf(c); need(p.get('shop_id') === c.shop, 'SHOP_MISMATCH')
    return grant(await ask(at, m, '/api/v2/auth/token/get', {}, null, { code: p.get('code'), partner_id: Number(setting(at.env, 'SHOPEE_PARTNER_ID', m)), shop_id: Number(c.shop) }), at, c.shop)
  },
  async verify(id, at) {
    const c = await load(at, id), b = await (await as(at, c))('/api/v2/shop/get_shop_info'); need(b.status === 'NORMAL', 'SHOP_NOT_ACTIVE'); need(b.region === 'ID' || b.region === 'MY', 'MARKET_MISMATCH')
    return { shop: c.shop, market: b.region, expires: b.expire_time * 1000, operations: ['order_read', 'stock', 'statement'] }
  },
  async page(id, cursor, at) {
    const c = await load(at, id), go = await as(at, c), w = window(cursor, at.now, 14 * DAY, DAY)
    const l = (await go('/api/v2/order/get_order_list', { time_range_field: 'update_time', time_from: Math.floor(w.from / 1000), time_to: Math.floor(w.to / 1000), page_size: 20, ...(w.next ? { cursor: w.next } : {}) })).response
    const got = await detail(go, l.order_list.map((x: Row) => plain(x.order_sn))); need(got.length === l.order_list.length, 'PAGE_INCOMPLETE')
    return { orders: got.filter(o => !early.has(o.order_status)).map(o => order(o, marketOf(c))), cursor: advance(w, l.more ? l.next_cursor : ''), more: !!l.more }
  },
  async getOrder(id, ext, at) { const c = await load(at, id), [o] = await detail(await as(at, c), [plain(ext)]); need(o, 'ORDER_NOT_FOUND', 404); return early.has(o.order_status) ? { ext, origin: 'shopee', currency: o.currency, lines: [] } : order(o, marketOf(c)) },
  async publishAllocation(id, item, variation, qty, _key, at) {
    const c = await load(at, id), r = (await (await as(at, c))('/api/v2/product/update_stock', {}, { item_id: Number(plain(item)), stock_list: [{ model_id: Number(variation || 0), seller_stock: [{ stock: qty }] }] })).response
    if (r.failure_list?.length || !r.success_list?.length) refused(r.failure_list?.[0]?.failed_reason ? 'stock_refused' : 'no_result'); return { receipt: 'shopee' }
  },
  async readAllocation(id, item, variation, at) {
    const c = await load(at, id), go = await as(at, c)
    const info = variation ? (await go('/api/v2/product/get_model_list', { item_id: plain(item) })).response.model.find((x: Row) => String(x.model_id) === variation)?.stock_info_v2 : (await go('/api/v2/product/get_item_base_info', { item_id_list: plain(item) })).response.item_list?.[0]?.stock_info_v2
    need(info?.seller_stock, 'LISTING_NOT_FOUND', 404); return info.seller_stock.reduce((a: number, x: Row) => a + x.stock, 0)
  },
  async statements(id, from, to, cursor, at) {
    const c = await load(at, id), m = marketOf(c), go = await as(at, c), page = Number(cursor || 1)
    const l = (await go('/api/v2/payment/get_escrow_list', { release_time_from: dayStart(from, m) / 1000, release_time_to: dayStart(to, m) / 1000 + 86399, page_size: 10, page_no: page })).response, out = []
    for (const x of l.escrow_list) { const d = (await go('/api/v2/payment/get_escrow_detail', { order_sn: plain(x.order_sn) })).response; out.push(escrow(x.order_sn, x.escrow_release_time, x.payout_amount, d.order_income, m)) }
    return { statements: out, cursor: l.more ? String(page + 1) : '', more: !!l.more }
  },
  /** hex HMAC of the called address, a bar and the untouched body. */
  authentic: async (m, raw, h, at) => same(h.get('authorization') ?? '', await hmac(setting(at.env, 'SHOPEE_PARTNER_KEY', m), at.url + '|' + raw)),
  async verifyEvent(id, raw, h, at) {
    const c = await load(at, id); if (!await shopee.authentic!(marketOf(c), raw, h, at)) return null
    let b: Row; try { b = JSON.parse(raw) } catch { return null }
    if (String(b.shop_id) !== c.shop) return null
    if (b.code === 3 && b.data?.ordersn) return { event: `3:${b.data.ordersn}:${b.data.status}:${b.data.update_time}`, ext: plain(b.data.ordersn), revision: Number(b.data.update_time) || 0, kind: 'order' }
    return { event: `${b.code}:${b.timestamp}`, ext: c.shop, revision: Number(b.timestamp) || 0, kind: b.code === 2 ? 'revoked' : b.code === 12 ? 'expiring' : 'other' }
  }
}
