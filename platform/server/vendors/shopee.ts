// Shopee Open Platform v2. Sources and check dates are in docs/commerce/VENDOR_APIS.md.
import { Busy } from '../adapters.ts'
import type { At, Bundle, ExtLine, ExtOrder, ExtReturn, Grant, Label, VendorTransport, Way } from '../adapters.ts'
import { need, same } from '../core.ts'
import type { Market, Row } from '../core.ts'
import { absent, advance, balance, call, dayOf, dayStart, decimal, file, held, hmac, load, marketOf, minor, money, plain, refused, setting, window } from './shared.ts'

const DAY = 86400000, live = 'https://partner.shopeemobile.com', test = 'https://openplatform.sandbox.test-stable.shopee.sg'
const sandbox = (at: At, m: Market) => setting(at.env, 'SHOPEE_SANDBOX', m) === '1'
const base = (at: At, m: Market) => sandbox(at, m) ? test : live
/** hex HMAC-SHA256 of partner id, path, seconds, and for shop calls the access token and shop id. */
export const sign = (key: string, partner: string, path: string, at: number, access = '', shop = '') => hmac(key, partner + path + at + access + shop)
async function signed(at: At, m: Market, path: string, q: Record<string, string | number>, who: { access: string; shop: string } | null) {
  const partner = setting(at.env, 'SHOPEE_PARTNER_ID', m), ts = Math.floor(at.now / 1000), sig = await sign(setting(at.env, 'SHOPEE_PARTNER_KEY', m), partner, path, ts, who?.access, who?.shop)
  const s = new URLSearchParams({ partner_id: partner, timestamp: String(ts), sign: sig, ...(who ? { access_token: who.access, shop_id: who.shop } : {}), ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) })
  return `${base(at, m)}${path}?${s}`
}
const sent = (body?: Row): RequestInit => body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}
async function ask(at: At, m: Market, path: string, q: Record<string, string | number>, who: { access: string; shop: string } | null, body?: Row) {
  const r = await call(await signed(at, m, path, q, who), sent(body))
  if (r.status !== 200 || r.body?.error) refused(r.body?.error || r.status); return r.body
}
const grant = (b: Row, at: At, shop: string): Grant => { need(b.access_token && b.refresh_token && b.expire_in > 0, 'VENDOR_REFUSED'); return { access: b.access_token, refresh: b.refresh_token, accessUntil: at.now + b.expire_in * 1000, refreshUntil: at.now + 30 * DAY, ref: shop } }
async function as(at: At, c: Row) {
  const m = marketOf(c), h = await held(at, c, async g => grant(await ask(at, m, '/api/v2/auth/access_token/get', {}, null, { refresh_token: g.refresh, partner_id: Number(setting(at.env, 'SHOPEE_PARTNER_ID', m)), shop_id: Number(c.shop) }), at, c.shop))
  const who = { access: h.access, shop: c.shop }, go = (path: string, q: Record<string, string | number> = {}, body?: Row) => ask(at, m, path, q, who, body)
  return Object.assign(go, { file: async (path: string, body: Row) => file(await signed(at, m, path, {}, who), sent(body)) })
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
/** The one package that holds exactly these lines. Orders that Shopee split are left to a person. */
async function packageOf(go: Awaited<ReturnType<typeof as>>, b: Bundle) {
  const o = (await go('/api/v2/order/get_order_detail', { order_sn_list: plain(b.ext), response_optional_fields: 'item_list,package_list' })).response.order_list?.[0]; need(o, 'ORDER_NOT_FOUND', 404)
  if (['CANCELLED', 'IN_CANCEL'].includes(o.order_status)) return { o, n: '', p: null, cancelled: true }
  const all = (o.package_list ?? []) as Row[]; need(all.length === 1 && all[0].package_number, 'PACKAGE_REVIEW', 409, { found: all.length })
  const key = (i: Row) => [i.item_id, i.model_id || 0].join('.'), want = new Map<string, number>(), have = new Map<string, number>()
  for (const l of b.lines) { const k = [l.item, l.variation || 0].join('.'); want.set(k, (want.get(k) ?? 0) + l.units) } for (const i of all[0].item_list as Row[]) have.set(key(i), (have.get(key(i)) ?? 0) + i.model_quantity)
  need(want.size === have.size && [...want].every(([k, n]) => have.get(k) === n), 'PACKAGE_REVIEW', 409, { found: 1 })
  const n = plain(all[0].package_number), p = (await go('/api/v2/order/get_package_detail', { package_number_list: n })).response.package_list?.[0]; need(p, 'PACKAGE_REVIEW', 409, { found: 0 }); return { o, n, p, cancelled: false }
}
const states: Record<string, 'live' | 'review' | 'off'> = { NORMAL: 'live', REVIEWING: 'review' }
export const shopee: VendorTransport = {
  missing: (at, m) => absent(at.env, m, 'SHOPEE_PARTNER_ID', 'SHOPEE_PARTNER_KEY'),
  signIn(m, state, callback, at) { return (sandbox(at, m) ? 'https://open.sandbox.test-stable.shopee.com' : 'https://open.shopee.com') + '/auth?' + new URLSearchParams({ partner_id: setting(at.env, 'SHOPEE_PARTNER_ID', m), auth_type: 'seller', redirect_uri: callback, response_type: 'code', state }) },
  async exchange(id, p, at) {
    const c = await load(at, id), m = marketOf(c); need(p.get('shop_id') === c.shop, 'SHOP_MISMATCH')
    return grant(await ask(at, m, '/api/v2/auth/token/get', {}, null, { code: p.get('code'), partner_id: Number(setting(at.env, 'SHOPEE_PARTNER_ID', m)), shop_id: Number(c.shop) }), at, c.shop)
  },
  async verify(id, at) {
    const c = await load(at, id), b = await (await as(at, c))('/api/v2/shop/get_shop_info'); need(b.status === 'NORMAL', 'SHOP_NOT_ACTIVE'); need(b.region === 'ID' || b.region === 'MY', 'MARKET_MISMATCH')
    return { shop: c.shop, market: b.region, expires: b.expire_time * 1000, operations: ['order_read', 'stock', 'statement', 'offer', 'price', 'pack', 'label', 'return'] }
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
  async parcel(id, b, at) {
    const { p, n, cancelled } = await packageOf(await as(at, await load(at, id)), b); if (cancelled || !p) return { id: n, state: 'cancelled', tracking: '' }
    // Shopee's pages name only these two states. Any other counts as unknown unless the pickup time is filled in.
    return { id: n, tracking: p.tracking_number ?? '', state: p.pickup_done_time ? 'gone' : p.fulfillment_status === 'LOGISTICS_READY' ? 'open' : p.fulfillment_status === 'LOGISTICS_REQUEST_CREATED' ? 'arranged' : 'unknown' }
  },
  async ways(id, b, at) {
    const go = await as(at, await load(at, id)), { n, cancelled } = await packageOf(go, b); need(!cancelled, 'SOURCE_CANCELLED')
    const r = (await go('/api/v2/logistics/get_shipping_parameter', { order_sn: b.ext, package_number: n })).response, out: Way[] = [], wants = r.info_needed ?? {}
    // Only the fields we can answer. A carrier that wants a sender name or its own number is arranged in Seller Centre.
    if (wants.pickup && wants.pickup.every((x: string) => ['address_id', 'pickup_time_id'].includes(x))) {
      if (!wants.pickup.length) out.push({ id: 'pickup', kind: 'pickup', place: '', from: null, to: null })
      else for (const a of (r.pickup?.address_list ?? []) as Row[]) { const place = [a.address, a.city].filter(Boolean).join(', '), slots = (a.time_slot_list ?? []) as Row[]; if (slots.length) for (const s of slots) out.push({ id: `pickup/${a.address_id}/${s.pickup_time_id}`, kind: 'pickup', place, from: s.date ? s.date * 1000 : null, to: null }); else out.push({ id: `pickup/${a.address_id}`, kind: 'pickup', place, from: null, to: null }) }
    }
    if (wants.dropoff && wants.dropoff.every((x: string) => x === 'branch_id')) { if (!wants.dropoff.length) out.push({ id: 'dropoff', kind: 'dropoff', place: '', from: null, to: null }); else for (const x of (r.dropoff?.branch_list ?? []) as Row[]) out.push({ id: `dropoff/${x.branch_id}`, kind: 'dropoff', place: [x.address, x.city].filter(Boolean).join(', '), from: null, to: null }) }
    return out
  },
  async arrange(id, b, way, at) {
    const go = await as(at, await load(at, id)), { n, cancelled } = await packageOf(go, b), [kind, a, slot] = way.split('/'); need(!cancelled, 'SOURCE_CANCELLED'); need(kind === 'pickup' || kind === 'dropoff', 'SHIP_METHOD', 400)
    await go('/api/v2/logistics/ship_order', {}, { order_sn: b.ext, package_number: n, [kind]: a ? kind === 'pickup' ? { address_id: Number(plain(a)), ...(slot ? { pickup_time_id: slot } : {}) } : { branch_id: Number(plain(a)) } : {} })
  },
  async label(id, b, at): Promise<Label> {
    const go = await as(at, await load(at, id)), { n, p, cancelled } = await packageOf(go, b); need(!cancelled && p, 'SOURCE_CANCELLED'); need(p.tracking_number, 'NO_TRACKING_YET')
    const one = { order_sn: b.ext, package_number: n }, first = (r: Row) => { const x = r.response?.result_list?.[0]; return x ?? {} }
    const kind = first(await go('/api/v2/logistics/get_shipping_document_parameter', {}, { order_list: [one] })); if (kind.fail_error) refused(kind.fail_error); const type = kind.suggest_shipping_document_type; need(type, 'LABEL_FORMAT')
    // Shopee prepares the file first. A second request for the same package finds it ready.
    const state = async () => first(await go('/api/v2/logistics/get_shipping_document_result', {}, { order_list: [{ ...one, shipping_document_type: type }] })).status
    let s = await state(); if (s !== 'READY' && s !== 'PROCESSING') { const made = first(await go('/api/v2/logistics/create_shipping_document', {}, { order_list: [{ ...one, tracking_number: p.tracking_number, shipping_document_type: type }] })); if (made.fail_error) refused(made.fail_error); s = await state() }
    if (s !== 'READY') throw new Busy('label is being prepared')
    const f = await go.file('/api/v2/logistics/download_shipping_document', { shipping_document_type: type, order_list: [one] }); return 'pdf' in f ? f : refused(f.body?.error)
  },
  async offer(id, item, variation, at) {
    const c = await load(at, id), go = await as(at, c), i = (await go('/api/v2/product/get_item_base_info', { item_id_list: plain(item) })).response.item_list?.[0]; need(i, 'LISTING_NOT_FOUND', 404)
    const k = variation ? (await go('/api/v2/product/get_model_list', { item_id: plain(item) })).response.model.find((x: Row) => String(x.model_id) === variation) : i; need(k?.price_info?.[0], 'LISTING_NOT_FOUND', 404); const p = k.price_info[0]
    return { title: String(i.item_name ?? ''), price: minor(p.original_price, money(marketOf(c))), state: k.model_status === 'MODEL_UNAVAILABLE' ? 'off' : states[i.item_status] ?? 'off', locked: !!(k.has_promotion || k.promotion_id || i.has_promotion), category: String(i.category_id ?? '') }
  },
  async publishPrice(id, item, variation, amount, at) {
    const c = await load(at, id), r = (await (await as(at, c))('/api/v2/product/update_price', {}, { item_id: Number(plain(item)), price_list: [{ model_id: Number(variation || 0), original_price: Number(decimal(amount, marketOf(c))) }] })).response
    if (r.failure_list?.length || !r.success_list?.length) refused('price_refused')
  },
  async publishTitle(id, item, title, at) { await (await as(at, await load(at, id)))('/api/v2/product/update_item', {}, { item_id: Number(plain(item)), item_name: title }) },
  async returns(id, cursor, at) {
    const go = await as(at, await load(at, id)), w = window(cursor, at.now, 14 * DAY, 14 * DAY), page = Number(w.next || 0)
    const r = (await go('/api/v2/returns/get_return_list', { page_no: page, page_size: 40, update_time_from: Math.floor(w.from / 1000), update_time_to: Math.floor(w.to / 1000) })).response
    return { returns: ((r.return ?? []) as Row[]).map((x): ExtReturn => ({ ext: plain(x.return_sn), order: plain(x.order_sn), status: String(x.status), ended: x.status === 'CANCELLED', goods: x.return_solution === undefined ? !!x.needs_logistics : x.return_solution === 0, at: x.update_time * 1000, lines: ((x.item ?? []) as Row[]).map(i => ({ line: '', item: plain(i.item_id), variation: i.model_id ? plain(i.model_id) : '', units: i.amount })) })), cursor: advance(w, r.more ? String(page + 1) : ''), more: !!r.more }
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
