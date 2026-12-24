// TikTok Shop Partner API, which since the merger also serves Tokopedia. One Indonesian shop holds both storefronts; `commerce_platform` tells them apart.
import type { At, Bundle, ExtLine, ExtOrder, ExtReturn, Grant, VendorTransport, Way } from '../adapters.ts'
import { Db, need, same } from '../core.ts'
import type { Market, Row } from '../core.ts'
import { absent, advance, balance, call, dayOf, dayStart, decimal, held, hmac, link, load, marketOf, minor, money, plain, refused, setting, window } from './shared.ts'

const DAY = 86400000, host = 'https://open-api.tiktokglobalshop.com', door = 'https://auth.tiktok-shops.com'
/** hex HMAC-SHA256 of secret + path + sorted name and value pairs + body + secret. */
export const sign = (key: string, path: string, q: Record<string, string>, body = '') => hmac(key, key + path + Object.keys(q).filter(k => k !== 'sign' && k !== 'access_token').sort().map(k => k + q[k]).join('') + body + key)
async function ask(at: At, m: Market, access: string, path: string, q: Record<string, string | number>, body?: Row) {
  const p: Record<string, string> = { app_key: setting(at.env, 'TIKTOK_APP_KEY', m), timestamp: String(Math.floor(at.now / 1000)), ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) }, text = body ? JSON.stringify(body) : ''
  const s = new URLSearchParams({ ...p, sign: await sign(setting(at.env, 'TIKTOK_APP_SECRET', m), path, p, text) })
  const r = await call(`${host}${path}?${s}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-tts-access-token': access }, ...(body ? { body: text } : {}) })
  if (r.status !== 200 || r.body?.code !== 0) refused(r.body?.code ?? r.status); return r.body.data ?? {}
}
async function token(at: At, m: Market, path: string, q: Record<string, string>) {
  const r = await call(`${door}${path}?${new URLSearchParams({ app_key: setting(at.env, 'TIKTOK_APP_KEY', m), app_secret: setting(at.env, 'TIKTOK_APP_SECRET', m), ...q })}`); if (r.status !== 200 || r.body?.code !== 0) refused(r.body?.code ?? r.status)
  const d = r.body.data; need(d.user_type === undefined || d.user_type === 0, 'SELLER_ACCOUNT'); return d
}
/** These two times are moments, not durations. */
const grant = (d: Row, cipher: string, ref: string): Grant => ({ access: d.access_token, refresh: d.refresh_token, cipher, accessUntil: d.access_token_expire_in * 1000, refreshUntil: d.refresh_token_expire_in * 1000, ref })
async function shopOf(at: At, m: Market, access: string, shop: string) {
  const s = ((await ask(at, m, access, '/authorization/202309/shops', {})).shops as Row[]).find(x => String(x.id) === shop || x.code === shop); need(s, 'SHOP_MISMATCH'); need(s.region === m, 'MARKET_MISMATCH'); need(s.seller_type !== 'CROSS_BORDER', 'MARKET_MISMATCH'); return s
}
async function as(at: At, c: Row) {
  const m = marketOf(c), h = await held(at, c, async g => grant(await token(at, m, '/api/v2/token/refresh', { refresh_token: g.refresh, grant_type: 'refresh_token' }), g.cipher, g.ref))
  return { h, go: (path: string, q: Record<string, string | number> = {}, body?: Row) => ask(at, m, h.access, path, { shop_cipher: h.cipher, ...q }, body) }
}
const origins: Record<string, string> = { TIKTOK_SHOP: 'tiktok', TIKTOK_SHOP_APP: 'tiktok', TOKOPEDIA: 'tokopedia' }, running = new Set(['ON_HOLD', 'AWAITING_SHIPMENT', 'PARTIALLY_SHIPPING', 'AWAITING_COLLECTION', 'IN_TRANSIT', 'DELIVERED', 'COMPLETED'])
export function order(o: Row, m: Market): ExtOrder {
  // Malaysia has one storefront. In Indonesia a missing or new value is never assumed to be either.
  const origin = origins[o.commerce_platform] ?? (m === 'MY' && !o.commerce_platform ? 'tiktok' : ''), cur = money(m); let hold = ''
  if (o.status !== 'CANCELLED' && !running.has(o.status)) hold = 'STATUS_UNKNOWN'; if (o.is_sample_order) hold ||= 'SAMPLE_ORDER'; if (o.fulfillment_type !== 'FULFILLMENT_BY_SELLER') hold ||= 'PLATFORM_WAREHOUSE'
  const lines = (o.line_items ?? []).map((i: Row): ExtLine => {
    const cancelled = o.status === 'CANCELLED' || i.display_status === 'CANCELLED'; if (!cancelled && i.combined_listing_skus?.length) hold ||= 'BUNDLE_REVIEW'
    return { line: plain(i.id), item: plain(i.product_id), variation: plain(i.sku_id), units: 1, amount: minor(i.original_price, cur) - minor(i.seller_discount || 0, cur), revision: o.update_time, status: cancelled ? 'cancelled' : 'new', pickup: '', attribution: 'unknown', deadline: o.rts_sla_time ? o.rts_sla_time * 1000 : null }
  })
  return { ext: plain(o.id), origin, currency: o.line_items?.[0]?.currency ?? cur, lines, ...(hold ? { hold } : {}) }
}
const total = (o: Row | undefined, pick: (k: string) => boolean, cur: string) => Object.entries(o ?? {}).filter(([k, v]) => pick(k) && v !== '' && v != null).reduce((a, [, v]) => a + minor(v, cur), 0)
export function payout(st: Row, rows: Row[], m: Market) {
  const cur = money(m), lines: { order: string; line: string; kind: string; amount: number }[] = [], v = (x: unknown) => x === '' || x == null ? 0 : minor(x, cur)
  for (const t of rows) {
    if (t.type !== 'ORDER') { lines.push({ order: t.adjustment_order_id || t.associated_order_id || 'none', line: '', kind: t.type === 'RESERVE' ? 'reserve' : 'tiktok:' + String(t.type).slice(0, 33), amount: v(t.type === 'RESERVE' ? t.reserve_amount : t.adjustment_amount) }); continue }
    const r = t.revenue_breakdown ?? {}, fee = t.fee_tax_breakdown?.fee, tax = total(t.fee_tax_breakdown?.tax, () => true, cur), affiliate = total(fee, k => /^affiliate_(commission|partner_commission|ads_commission)_amount$/.test(k), cur), commission = total(fee, k => k === 'platform_commission_amount' || k === 'referral_fee_amount', cur)
    const gross = v(r.subtotal_before_discount_amount) - Math.abs(v(r.seller_discount_amount)), put = (kind: string, amount: number) => { if (amount) lines.push({ order: plain(t.order_id), line: '', kind, amount }) }
    put('item_gross', gross); put('refund', v(t.revenue_amount) - gross); put('carrier_fee', v(t.shipping_cost_amount)); put('commission', commission); put('affiliate_fee', affiliate); put('tax', tax); put('service_fee', v(t.fee_tax_amount) - commission - affiliate - tax)
  }
  const declared = v(st.settlement_amount); return { ext: 'tts.' + plain(st.id), day: dayOf(st.statement_time * 1000, m), declared, lines: balance(lines, declared) }
}
/** The seller warehouse that holds this listing: the mapped one, or the only one. */
async function warehouse(at: At, c: Row, variation: string, go: Awaited<ReturnType<typeof as>>['go']) {
  const k = ((await go('/product/202309/inventory/search', {}, { sku_ids: [plain(variation)] })).inventory as Row[]).flatMap(p => p.skus).find((s: Row) => s.id === variation); need(k, 'LISTING_NOT_FOUND', 404)
  const mapped = (await new Db(at.env.DB).one('SELECT pickup_point FROM listing WHERE connection=? AND variation=?', c.id, variation))?.pickup_point, all = k.warehouse_inventory as Row[], hit = mapped ? all.filter(x => x.warehouse_id === mapped) : all
  need(hit.length === 1, 'WAREHOUSE_REVIEW', 409, { found: hit.length }); return hit[0]
}
type Go = Awaited<ReturnType<typeof as>>['go']
/** The one package that holds exactly these lines. Split or combined packages are left to a person. */
async function packageOf(go: Go, b: Bundle) {
  const o = (await go('/order/202507/orders', { ids: plain(b.ext) })).orders?.[0] as Row; need(o, 'ORDER_NOT_FOUND', 404); if (o.status === 'CANCELLED') return null
  const ids = new Set(b.lines.map(l => l.line)), of = new Set(((o.line_items ?? []) as Row[]).filter(i => ids.has(String(i.id))).map(i => String(i.package_id ?? ''))), n = [...of][0]; need(of.size === 1 && n, 'PACKAGE_REVIEW', 409, { found: of.size })
  const p = await go(`/fulfillment/202309/packages/${plain(n)}`), held = new Set(((p.order_line_item_ids ?? []) as unknown[]).map(String)); need(held.size === ids.size && [...ids].every(x => held.has(x)) && p.split_and_combine_tag !== 'COMBINE', 'PACKAGE_REVIEW', 409, { found: 1 }); return { n, p }
}
const phase: Record<string, 'open' | 'arranged' | 'gone' | 'cancelled'> = { TO_FULFILL: 'open', PROCESSING: 'arranged', FULFILLING: 'gone', COMPLETED: 'gone', CANCELLED: 'cancelled' }
export const tiktok: VendorTransport = {
  missing: (at, m) => absent(at.env, m, 'TIKTOK_APP_KEY', 'TIKTOK_APP_SECRET', 'TIKTOK_SERVICE_ID'),
  signIn: (m, state, _callback, at) => 'https://services.tiktokshop.com/open/authorize?' + new URLSearchParams({ service_id: setting(at.env, 'TIKTOK_SERVICE_ID', m), state }),
  async exchange(id, p, at) { const c = await load(at, id), m = marketOf(c), d = await token(at, m, '/api/v2/token/get', { auth_code: p.get('code') ?? '', grant_type: 'authorized_code' }), s = await shopOf(at, m, d.access_token, c.shop); return grant(d, s.cipher, String(s.id)) },
  async verify(id, at) { const c = await load(at, id), m = marketOf(c), { h } = await as(at, c); await shopOf(at, m, h.access, c.shop); return { shop: c.shop, market: m, expires: h.refreshUntil, operations: ['order_read', 'stock', 'statement', 'offer', 'price', 'pack', 'label', 'return'] } },
  async page(id, cursor, at) {
    const c = await load(at, id), m = marketOf(c), { go } = await as(at, c), w = window(cursor, at.now, 7 * DAY, DAY)
    const d = await go('/order/202309/orders/search', { page_size: 20, sort_field: 'update_time', sort_order: 'ASC', ...(w.next ? { page_token: w.next } : {}) }, { update_time_ge: Math.floor(w.from / 1000), update_time_lt: Math.floor(w.to / 1000) })
    // The other storefront of the same shop has its own connection. Its orders are left to it; an unknown origin is kept for review.
    const twins = new Set((await new Db(at.env.DB).all('SELECT origin FROM connection WHERE entity=? AND namespace=? AND shop=? AND id<>?', c.entity, c.namespace, c.shop, c.id)).map(x => x.origin))
    return { orders: ((d.orders ?? []) as Row[]).filter(o => o.status !== 'UNPAID').map(o => order(o, m)).filter(o => !twins.has(o.origin)), cursor: advance(w, d.next_page_token || ''), more: !!d.next_page_token }
  },
  async getOrder(id, ext, at) { const c = await load(at, id), { go } = await as(at, c), o = (await go('/order/202507/orders', { ids: plain(ext) })).orders?.[0]; need(o, 'ORDER_NOT_FOUND', 404); return o.status === 'UNPAID' ? { ...order({ ...o, line_items: [] }, marketOf(c)), hold: undefined } : order(o, marketOf(c)) },
  async publishAllocation(id, item, variation, qty, _key, at) {
    const c = await load(at, id), { go } = await as(at, c), w = await warehouse(at, c, variation, go)
    const d = await go(`/product/202309/products/${plain(item)}/inventory/update`, {}, { skus: [{ id: plain(variation), inventory: [{ warehouse_id: w.warehouse_id, quantity: qty }] }] }); if (d.errors?.length) refused(d.errors[0].code); return { receipt: 'tiktok' }
  },
  async readAllocation(id, _item, variation, at) { const c = await load(at, id), { go } = await as(at, c); return (await warehouse(at, c, variation, go)).available_quantity },
  async statements(id, from, to, cursor, at) {
    const c = await load(at, id), m = marketOf(c), { go } = await as(at, c), d = await go('/finance/202309/statements', { sort_field: 'statement_time', sort_order: 'ASC', page_size: 5, statement_time_ge: dayStart(from, m) / 1000, statement_time_lt: dayStart(to, m) / 1000 + 86400, ...(cursor ? { page_token: cursor } : {}) }), out = []
    for (const s of (d.statements ?? []) as Row[]) {
      need(s.currency === money(m), 'CURRENCY'); const rows: Row[] = []; let next = ''
      do { const p = await go(`/finance/202501/statements/${plain(s.id)}/statement_transactions`, { sort_field: 'order_create_time', page_size: 100, ...(next ? { page_token: next } : {}) }); rows.push(...(p.transactions ?? [])); next = p.next_page_token || ''; need(rows.length <= 500, 'RANGE_TOO_LONG') } while (next)
      out.push(payout(s, rows, m))
    }
    return { statements: out, cursor: d.next_page_token || '', more: !!d.next_page_token }
  },
  async parcel(id, b, at) { const { go } = await as(at, await load(at, id)), x = await packageOf(go, b); return x ? { id: x.n, state: phase[x.p.package_status] ?? 'unknown', tracking: x.p.tracking_number ?? '' } : { id: '', state: 'cancelled', tracking: '' } },
  async ways(id, b, at) {
    const { go } = await as(at, await load(at, id)), x = await packageOf(go, b); need(x, 'SOURCE_CANCELLED'); need(x.p.shipping_type === 'TIKTOK', 'SELLER_SHIPPING')
    const d = await go(`/fulfillment/202309/packages/${x.n}/handover_time_slots`), out: Way[] = []
    // The vendor spells this field "avaliable".
    if (d.can_pickup) for (const s of (d.pickup_slots ?? []) as Row[]) if (s.avaliable) out.push({ id: `pickup/${s.start_time}/${s.end_time}`, kind: 'pickup', place: '', from: s.start_time * 1000, to: s.end_time * 1000 })
    if (d.can_drop_off) out.push({ id: 'dropoff', kind: 'dropoff', place: '', from: null, to: null }); return out
  },
  async arrange(id, b, way, at) {
    const { go } = await as(at, await load(at, id)), x = await packageOf(go, b), [kind, from, to] = way.split('/'); need(x, 'SOURCE_CANCELLED'); need(x.p.shipping_type === 'TIKTOK', 'SELLER_SHIPPING'); need(way === 'dropoff' || (kind === 'pickup' && Number(from) > 0 && Number(to) > Number(from)), 'SHIP_METHOD', 400)
    await go(`/fulfillment/202309/packages/${x.n}/ship`, {}, kind === 'dropoff' ? { handover_method: 'DROP_OFF' } : { handover_method: 'PICKUP', pickup_slot: { start_time: Number(from), end_time: Number(to) } })
  },
  async label(id, b, at) { const { go } = await as(at, await load(at, id)), x = await packageOf(go, b); need(x && x.p.package_status !== 'CANCELLED', 'SOURCE_CANCELLED'); return link((await go(`/fulfillment/202309/packages/${x.n}/shipping_documents`, { document_type: 'SHIPPING_LABEL', document_size: 'A6' })).doc_url) },
  async offer(id, item, variation, at) {
    const c = await load(at, id), { go } = await as(at, c), d = await go(`/product/202309/products/${plain(item)}`), k = ((d.skus ?? []) as Row[]).find(s => String(s.id) === variation); need(k?.price, 'LISTING_NOT_FOUND', 404); need(k.price.currency === money(marketOf(c)), 'CURRENCY')
    // No page says how a running promotion shows here. TikTok Shop refuses the price change instead.
    return { title: String(d.title ?? ''), price: minor(k.price.sale_price, money(marketOf(c))), state: d.audit?.status === 'AUDITING' ? 'review' : d.status === 'ACTIVATE' ? 'live' : 'off', locked: false, category: String((d.category_chains ?? []).at(-1)?.id ?? '') }
  },
  async publishPrice(id, item, variation, amount, at) { const c = await load(at, id), m = marketOf(c), { go } = await as(at, c); await go(`/product/202309/products/${plain(item)}/prices/update`, {}, { skus: [{ id: plain(variation), price: { amount: decimal(amount, m), currency: money(m) } }] }) },
  async publishTitle(id, item, title, at) { const { go } = await as(at, await load(at, id)); await go(`/product/202509/products/${plain(item)}/partial_edit`, {}, { title }) },
  async returns(id, cursor, at) {
    const { go } = await as(at, await load(at, id)), w = window(cursor, at.now, 14 * DAY, 14 * DAY)
    const d = await go('/return_refund/202610/returns/search', { page_size: 50, sort_field: 'update_time', sort_order: 'ASC', ...(w.next ? { page_token: w.next } : {}) }, { update_time_ge: Math.floor(w.from / 1000), update_time_lt: Math.floor(w.to / 1000) })
    return { returns: ((d.return_orders ?? []) as Row[]).map((x): ExtReturn => ({ ext: plain(x.return_id), order: plain(x.order_id), status: String(x.return_status), ended: /_REQUEST_CANCEL$/.test(x.return_status), goods: x.return_type === 'RETURN_AND_REFUND', at: x.update_time * 1000, lines: ((x.return_line_items ?? []) as Row[]).map(i => ({ line: plain(i.order_line_item_id), item: '', variation: '', units: 1 })) })), cursor: advance(w, d.next_page_token || ''), more: !!d.next_page_token }
  },
  /** hex HMAC of the app key followed by the untouched body. */
  authentic: async (m, raw, h, at) => same(h.get('authorization') ?? '', await hmac(setting(at.env, 'TIKTOK_APP_SECRET', m), setting(at.env, 'TIKTOK_APP_KEY', m) + raw)),
  async verifyEvent(id, raw, h, at) {
    const c = await load(at, id); if (!await tiktok.authentic!(marketOf(c), raw, h, at)) return null
    let b: Row; try { b = JSON.parse(raw) } catch { return null }
    const ref = (await new Db(at.env.DB).one('SELECT vendor_ref FROM channel_grant WHERE entity=? AND namespace=? AND shop=?', c.entity, c.namespace, c.shop))?.vendor_ref; if (String(b.shop_id) !== ref) return null
    const d = b.data ?? {}, event = String(b.tts_notification_id ?? `${b.type}:${d.order_id ?? ''}:${b.timestamp}`)
    return d.order_id ? { event, ext: plain(d.order_id), revision: Number(d.update_time ?? b.timestamp) || 0, kind: 'order' } : { event, ext: c.shop, revision: Number(b.timestamp) || 0, kind: 'other' }
  }
}
