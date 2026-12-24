// Lazada Open Platform. Each country has its own address and its own seller id; one sign-in service serves both.
import type { At, ExtLine, ExtOrder, Grant, VendorTransport } from '../adapters.ts'
import { Db, need, same } from '../core.ts'
import type { Market, Row } from '../core.ts'
import { absent, advance, balance, call, dayOf, dayStart, held, hmac, load, marketOf, minor, money, plain, refused, setting, window } from './shared.ts'

const DAY = 86400000, host: Record<Market, string> = { ID: 'https://api.lazada.co.id/rest', MY: 'https://api.lazada.com.my/rest' }, door = 'https://auth.lazada.com'
/** Upper-case hex HMAC-SHA256 of the path followed by every parameter name and value in name order. */
export const sign = async (key: string, path: string, q: Record<string, string>) => (await hmac(key, path + Object.keys(q).sort().map(k => k + q[k]).join(''))).toUpperCase()
async function ask(at: At, m: Market, root: string, path: string, q: Record<string, string | number>, access = '', post = false) {
  const p: Record<string, string> = { app_key: setting(at.env, 'LAZADA_APP_KEY', m), timestamp: String(at.now), sign_method: 'sha256', ...(access ? { access_token: access } : {}), ...Object.fromEntries(Object.entries(q).map(([k, v]) => [k, String(v)])) }
  const s = new URLSearchParams({ ...p, sign: await sign(setting(at.env, 'LAZADA_APP_SECRET', m), path, p) }).toString()
  const r = await call(root + path + (post ? '' : '?' + s), post ? { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded;charset=utf-8' }, body: s } : {})
  if (r.status !== 200 || String(r.body?.code) !== '0') refused(r.body?.code ?? r.status); return r.body
}
function grant(b: Row, at: At, m: Market, shop = ''): Grant {
  const site = (b.country_user_info ?? []).find((x: Row) => String(x.country).toLowerCase() === m.toLowerCase()); need(site, 'MARKET_MISMATCH'); need(!shop || [String(site.seller_id), String(site.short_code)].includes(shop), 'SHOP_MISMATCH')
  return { access: b.access_token, refresh: b.refresh_token, accessUntil: at.now + b.expires_in * 1000, refreshUntil: at.now + b.refresh_expires_in * 1000, ref: String(site.seller_id) }
}
async function as(at: At, c: Row) {
  const m = marketOf(c), h = await held(at, c, async g => { const n = await ask(at, m, door + '/rest', '/auth/token/refresh', { refresh_token: g.refresh }); return grant(n, at, m, c.shop) })
  return { h, go: (path: string, q: Record<string, string | number> = {}, post = false) => ask(at, m, host[m], path, q, h.access, post) }
}
/** Sent as ISO text or as milliseconds, depending on the call. */
const moment = (v: unknown) => /^\d{12,}$/.test(String(v)) ? Number(v) : Date.parse(String(v)) || 0
const running = new Set(['pending', 'topack', 'packed', 'toship', 'ready_to_ship', 'shipping', 'shipped', 'delivered']), back = new Set(['returned', 'failed', 'lost'])
/** Every Lazada order item is one unit with its own id and its own state. */
export function order(ext: string, items: Row[], m: Market): ExtOrder {
  let hold = ''; const lines: ExtLine[] = []
  for (const i of items) {
    if (i.status === 'unpaid') continue
    const cancelled = i.status === 'canceled'; if (!cancelled && !running.has(i.status)) hold ||= back.has(i.status) ? 'RETURN_REVIEW' : 'STATUS_UNKNOWN'; if (String(i.is_fbl) === '1') hold ||= 'PLATFORM_WAREHOUSE'
    lines.push({ line: plain(i.order_item_id), item: plain(i.product_id), variation: plain(i.sku_id), units: 1, amount: minor(i.item_price, money(m)), revision: Math.floor(moment(i.updated_at) / 1000), status: cancelled ? 'cancelled' : 'new', pickup: '', attribution: 'unknown', deadline: moment(i.sla_time_stamp) || null })
  }
  return { ext, origin: 'lazada', currency: items[0]?.currency ?? money(m), lines, ...(hold ? { hold } : {}) }
}
/** A type id counts only when Lazada's own name in the same row says the same thing. The open platform page does not list the ids, so nothing is classified by number alone. */
const types: [string, RegExp, string][] = [['13', /item price credit/i, 'item_gross'], ['16', /commission/i, 'commission'], ['15', /commission/i, 'commission'], ['3', /payment fee/i, 'service_fee'], ['112', /sponsored/i, 'service_fee'], ['8', /shipping fee.*customer/i, 'buyer_shipping'], ['142', /shipping fee.*customer/i, 'buyer_shipping'], ['7', /shipping fee.*lazada/i, 'carrier_fee'], ['143', /shipping fee.*lazada/i, 'carrier_fee'], ['14', /reversal item price/i, 'refund']]
export const feeKind = (r: Row) => types.find(([id, name]) => String(r.fee_type) === id && name.test(`${r.fee_name ?? ''} ${r.transaction_type ?? ''}`))?.[2] ?? 'lazada:' + String(r.fee_type ?? 'none').replace(/[^\w-]/g, '').slice(0, 20)
export function payouts(rows: Row[], paid: Row[], m: Market) {
  const cur = money(m), groups = new Map<string, Row[]>(), out = []
  for (const r of rows) groups.set(String(r.statement), [...groups.get(String(r.statement)) ?? [], r])
  for (const [period, list] of groups) {
    const end = Date.parse(period.split(' - ')[1] ?? period), near = paid.filter(p => Math.abs(Date.parse(p.created_at) - end) <= 7 * DAY); need(end && near.length === 1, 'STATEMENT_AMBIGUOUS', 409, { period, found: near.length })
    const declared = minor(near[0].closing_balance, cur) - minor(near[0].opening_balance, cur)
    out.push({ ext: 'lzd.' + plain(near[0].statement_number), day: new Date(end + 12 * 3600000).toISOString().slice(0, 10), declared, lines: balance(list.map(r => ({ order: r.order_no ? plain(r.order_no) : 'none', line: r.orderItem_no ? plain(r.orderItem_no) : '', kind: feeKind(r), amount: minor(r.amount, cur) })), declared) })
  }
  return out
}
export const lazada: VendorTransport = {
  missing: (at, m) => absent(at.env, m, 'LAZADA_APP_KEY', 'LAZADA_APP_SECRET'),
  signIn: (m, state, callback, at) => door + '/oauth/authorize?' + new URLSearchParams({ response_type: 'code', force_auth: 'true', redirect_uri: callback, client_id: setting(at.env, 'LAZADA_APP_KEY', m), state }),
  async exchange(id, p, at) { const c = await load(at, id), m = marketOf(c); return grant(await ask(at, m, door + '/rest', '/auth/token/create', { code: p.get('code') ?? '' }), at, m, c.shop) },
  async verify(id, at) {
    const c = await load(at, id), { h, go } = await as(at, c), s = (await go('/seller/get')).data; need(String(s.seller_id) === h.ref && [String(s.seller_id), String(s.short_code)].includes(c.shop), 'SHOP_MISMATCH'); need(s.status === 'ACTIVE', 'SHOP_NOT_ACTIVE'); need(String(s.cb) !== 'true', 'MARKET_MISMATCH')
    return { shop: c.shop, market: marketOf(c), expires: h.refreshUntil, operations: ['order_read', 'stock', 'statement'] }
  },
  async page(id, cursor, at) {
    const c = await load(at, id), m = marketOf(c), { go } = await as(at, c), w = window(cursor, at.now, 7 * DAY, DAY), offset = Number(w.next || 0), size = 20
    const l = (await go('/orders/get', { update_after: new Date(w.from).toISOString(), update_before: new Date(w.to).toISOString(), sort_by: 'updated_at', sort_direction: 'ASC', offset, limit: size })).data.orders as Row[]
    const got: Row[] = l.length ? (await go('/orders/items/get', { order_ids: '[' + l.map(o => plain(o.order_id)).join(',') + ']' })).data : []; need(got.length === l.length, 'PAGE_INCOMPLETE')
    const more = l.length === size; return { orders: got.map(o => order(plain(o.order_id), o.order_items, m)).filter(o => o.lines.length), cursor: advance(w, more ? String(offset + size) : ''), more }
  },
  async getOrder(id, ext, at) { const c = await load(at, id), { go } = await as(at, c); return order(plain(ext), (await go('/order/items/get', { order_id: plain(ext) })).data, marketOf(c)) },
  async publishAllocation(id, item, variation, qty, _key, at) {
    const c = await load(at, id), { go } = await as(at, c); need(variation, 'VARIATION'); need(Number.isSafeInteger(qty) && qty >= 0, 'QUANTITY')
    await go('/product/stock/sellable/update', { payload: `<Request><Product><Skus><Sku><ItemId>${plain(item)}</ItemId><SkuId>${plain(variation)}</SkuId><SellableQuantity>${qty}</SellableQuantity></Sku></Skus></Product></Request>` }, true); return { receipt: 'lazada' }
  },
  async readAllocation(id, item, variation, at) {
    const c = await load(at, id), { go } = await as(at, c), k = (await go('/product/item/get', { item_id: plain(item) })).data.skus.find((x: Row) => String(x.SkuId) === variation); need(k, 'LISTING_NOT_FOUND', 404)
    const w = k.multiWarehouseInventories as Row[] | undefined; return w?.length ? w.reduce((a, x) => a + x.sellableQuantity, 0) : k.quantity
  },
  async statements(id, from, to, cursor, at) {
    const c = await load(at, id), m = marketOf(c), { go } = await as(at, c), rows: Row[] = []
    for (let offset = 0; ; offset += 500) { const d = (await go('/finance/transaction/details/get', { start_time: from, end_time: to, offset, limit: 500 })).data as Row[]; rows.push(...d); if (d.length < 500) break; need(rows.length < 2000, 'RANGE_TOO_LONG') }
    void cursor; const paid = rows.length ? (await go('/finance/payout/status/get', { created_after: dayOf(dayStart(from, m), m) })).data as Row[] : []
    return { statements: payouts(rows, paid, m), cursor: '', more: false }
  },
  /** hex HMAC of the app key followed by the untouched body. */
  authentic: async (m, raw, h, at) => same(h.get('authorization') ?? '', await hmac(setting(at.env, 'LAZADA_APP_SECRET', m), setting(at.env, 'LAZADA_APP_KEY', m) + raw)),
  async verifyEvent(id, raw, h, at) {
    const c = await load(at, id), m = marketOf(c); if (!await lazada.authentic!(m, raw, h, at)) return null
    let b: Row; try { b = JSON.parse(raw) } catch { return null }
    const ref = (await new Db(at.env.DB).one('SELECT vendor_ref FROM channel_grant WHERE entity=? AND namespace=? AND shop=?', c.entity, c.namespace, c.shop))?.vendor_ref
    if (String(b.seller_id) !== ref || b.site !== 'lazada_' + m.toLowerCase()) return null
    const d = b.data ?? {}; if (d.trade_order_id) return { event: [b.message_type, d.trade_order_id, d.trade_order_line_id, d.reverse_order_line_id ?? '', d.order_status, d.status_update_time].join(':'), ext: plain(d.trade_order_id), revision: Number(d.status_update_time) || 0, kind: 'order' }
    return { event: `${b.message_type}:${b.timestamp}`, ext: c.shop, revision: Number(b.timestamp) || 0, kind: 'other' }
  }
}
