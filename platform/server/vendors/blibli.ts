// Blibli Seller API v2, Indonesia only. Access is by keys issued to one store, so there is no sign-in page.
// Blibli's optional request and notification signature is shown only as a picture in its guide, so it is not implemented: leave the Signature Key unset and poll.
import type { At, Bundle, ExtLine, ExtOrder, ExtReturn, Package, VendorTransport } from '../adapters.ts'
import { Db, need } from '../core.ts'
import type { Row } from '../core.ts'
import { absent, balance, call, dayOf, dayStart, load, minor, pdf, plain, refused, setting } from './shared.ts'

const DAY = 86400000, live = 'https://api.blibli.com/v2', names = ['BLIBLI_CLIENT_ID', 'BLIBLI_CLIENT_KEY', 'BLIBLI_SELLER_KEY', 'BLIBLI_USERNAME']
async function ask(at: At, c: Row, method: string, path: string, q: Record<string, string | number> = {}, body?: Row) {
  need(c.route === 'blibli-id', 'MARKET_MISMATCH'); need(!absent(at.env, 'ID', ...names).length, 'TRANSPORT_UNAVAILABLE')
  const v = (n: string) => setting(at.env, n, 'ID'), s = new URLSearchParams({ requestId: 'rona-' + crypto.randomUUID(), storeId: '10001', channelId: 'rona', storeCode: c.shop, username: v('BLIBLI_USERNAME'), ...Object.fromEntries(Object.entries(q).map(([k, x]) => [k, String(x)])) })
  const r = await call(`${live}/proxy${path}?${s}`, { method, headers: { authorization: 'Basic ' + btoa(v('BLIBLI_CLIENT_ID') + ':' + v('BLIBLI_CLIENT_KEY')), 'api-seller-key': v('BLIBLI_SELLER_KEY'), accept: 'application/json', 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  if (r.status >= 300 || r.body?.errorCode) refused(r.body?.errorCode ?? r.status); return r.body
}
const running = new Set(['FP', 'PF', 'PU', 'CX', 'BP', 'D', 'CR'])
/** The list is grouped by package. Order items are regrouped by order, so page or package order never matters. */
export function orders(content: Row[]): ExtOrder[] {
  const out = new Map<string, ExtOrder>()
  for (const i of content.flatMap(p => p.orderItems as Row[])) {
    const o = i.order, ext = plain(o.id), at = out.get(ext) ?? { ext, origin: 'blibli', currency: 'IDR', lines: [] as ExtLine[] }; out.set(ext, at)
    if (o.itemStatus === 'C') continue // Paid, but still in Blibli's own fraud check.
    const cancelled = ['X', 'OS'].includes(o.itemStatus) || o.quantity === 0; if (!cancelled && !running.has(o.itemStatus)) at.hold ||= 'STATUS_UNKNOWN'; if (o.itemStatus === 'PF') at.hold ||= 'PARTIAL_CANCEL'; if (i.flag?.fulfilledByBlibli) at.hold ||= 'PLATFORM_WAREHOUSE'
    // Blibli gives no revision number. Cancelled is final, so it always outranks new.
    if (!at.lines.some(l => l.line === String(o.itemId))) at.lines.push({ line: plain(o.itemId), item: plain(i.product.blibliSku), variation: '', units: cancelled ? 0 : o.quantity, amount: minor(i.product.finalPrice, 'IDR'), revision: cancelled ? 2 : 1, status: cancelled ? 'cancelled' : 'new', pickup: i.pickupPoint?.code ?? '', attribution: 'unknown', deadline: o.autoCancelTimestamp || null })
  }
  return [...out.values()].filter(o => o.lines.length)
}
/** Charges are published with either sign, so each is booked as a deduction. A wrong reading surfaces as the unclassified remainder. */
export function settlement(s: Row, items: Row[], adjustments: Row[], home: (item: string) => string) {
  const less = (v: unknown) => -Math.abs(minor(v ?? 0, 'IDR')), lines = items.flatMap(i => { const line = plain(i.orderItemNo), order = home(line); return ([['item_gross', minor(i.sales ?? 0, 'IDR')], ['commission', less(i.commission)], ['service_fee', less(i.transactionFee) + less(i.paymentFeeBySeller)], ['tax', less(i.pph23)], ['seller_discount', less(i.sellerPromo)], ['carrier_fee', less(i.sellerShipping)]] as [string, number][]).map(([kind, amount]) => ({ order, line, kind, amount })) })
  for (const a of adjustments) lines.push({ order: 'none', line: '', kind: 'blibli:' + String(a.type).toLowerCase().replace(/[^a-z]+/g, '_').slice(0, 32), amount: minor(a.totalAdjustment ?? 0, 'IDR') })
  const declared = minor(s.totalPayment, 'IDR'); return { ext: 'bli.' + plain(s.settlementId), day: dayOf(s.paymentDate, 'ID'), declared, lines: balance(lines, declared) }
}
const stockOf = async (at: At, c: Row, item: string) => {
  const pp = (await new Db(at.env.DB).one("SELECT pickup_point FROM listing WHERE connection=? AND item=? AND state='mapped'", c.id, item))?.pickup_point; need(pp, 'PICKUP_POINT')
  return { pp, product: plain(item).split('-').slice(0, 3).join('-') }
}
/** Our lines as Blibli holds them now, with the package each one is in. */
async function mine(at: At, c: Row, b: Bundle) {
  const r = await ask(at, c, 'POST', '/seller/v1/orders/packages/filter', {}, { filter: { orderOrOrderItemIds: [plain(b.ext)] }, paging: { page: 0, size: 50 } }), ids = new Set(b.lines.map(l => l.line))
  const hit = ((r.content ?? []) as Row[]).flatMap(p => (p.orderItems as Row[]).map(i => ({ ...i, packageId: p.packageId } as Row))).filter(i => ids.has(String(i.order.itemId))); need(new Set(hit.map(i => String(i.order.itemId))).size === ids.size, 'PACKAGE_REVIEW', 409, { found: hit.length }); return hit
}
const before = new Set(['FP', 'PF']), gone = new Set(['CX', 'D'])
export function packed(items: Row[]): Package {
  const id = String(items[0]?.packageId ?? ''), tracking = String(items[0]?.logistic?.awbNumber ?? ''), every = (f: (i: Row) => boolean) => items.length > 0 && items.every(f), st = (i: Row) => i.order.itemStatus
  if (items.some(i => ['X', 'OS'].includes(st(i)) || i.customerCancelRequest === 'REQUESTED')) return { id, tracking, state: 'cancelled' }
  if (every(i => before.has(st(i)) && !i.flag?.packageCreated)) return { id: '', tracking: '', state: 'open' }
  if (!id || !every(i => String(i.packageId) === id && !!i.flag?.packageCreated)) return { id, tracking, state: 'unknown' }
  return { id, tracking, state: every(i => before.has(st(i))) ? 'arranged' : every(i => st(i) === 'PU') ? 'ready' : every(i => gone.has(st(i))) ? 'gone' : 'unknown' }
}
const old = '/mta/api/businesspartner/v1/order', price = async (at: At, c: Row, item: string) => {
  const { pp, product } = await stockOf(at, c, item), r = await ask(at, c, 'POST', `/seller/v1/products/${product}/variants/filter`, {}, { filter: { blibliSku: item, pickupPointCode: pp }, paging: { page: 0, size: 10 } })
  const hit = ((r.content ?? []) as Row[]).filter(x => x.variant?.blibliSku === item && x.pickupPoint?.code === pp); need(hit.length === 1, 'LISTING_NOT_FOUND', 404); return { pp, product, x: hit[0] }
}
export const blibli: VendorTransport = {
  missing: (at, m) => m === 'ID' ? absent(at.env, m, ...names) : ['ID'],
  async verify(id, at) { const c = await load(at, id), s = (await ask(at, c, 'GET', '/seller/v1/stores')).content; need(s.code === c.shop, 'SHOP_MISMATCH'); need(s.status === 'ACTIVE', 'SHOP_NOT_ACTIVE'); return { shop: s.code, market: 'ID', expires: at.now + 30 * DAY, operations: ['order_read', 'stock', 'statement', 'offer', 'price', 'pack', 'label', 'return'] } },
  /** Blibli filters by the time an order passed its checks, not by last change. The last 14 days are read in rounds so later cancellations are seen. */
  async page(id, cursor, at) {
    const c = await load(at, id), page = /^\d{1,4}$/.test(cursor) ? Number(cursor) : 0
    const r = await ask(at, c, 'POST', '/seller/v1/orders/packages/filter', {}, { filter: { statusFPDateRange: { start: at.now - 14 * DAY, end: at.now } }, sorting: { by: 'statusFPUpdatedTimestamp', direction: 'DESC' }, paging: { page, size: 20 } }), more = page + 1 < (r.paging?.totalPage ?? 0)
    return { orders: orders(r.content ?? []), cursor: more ? String(page + 1) : '0', more }
  },
  async getOrder(id, ext, at) { const c = await load(at, id), r = await ask(at, c, 'POST', '/seller/v1/orders/packages/filter', {}, { filter: { orderOrOrderItemIds: [plain(ext)] }, paging: { page: 0, size: 50 } }), o = orders(r.content ?? []).find(x => x.ext === ext); need(o, 'ORDER_NOT_FOUND', 404); return o },
  async publishAllocation(id, item, _variation, qty, _key, at) { const c = await load(at, id), { pp } = await stockOf(at, c, item); await ask(at, c, 'PUT', `/seller/v1/products/${plain(item)}/stock`, { pickupPointCode: pp }, { availableStock: qty }); return { receipt: 'blibli' } },
  async readAllocation(id, item, _variation, at) {
    const c = await load(at, id), { pp, product } = await stockOf(at, c, item), r = await ask(at, c, 'POST', `/seller/v1/products/${product}/variants/filter`, {}, { filter: { blibliSku: item, pickupPointCode: pp }, paging: { page: 0, size: 10 } })
    const hit = (r.content ?? []).filter((x: Row) => x.variant?.blibliSku === item && x.pickupPoint?.code === pp); need(hit.length === 1, 'LISTING_NOT_FOUND', 404); return hit[0].stock.seller.available
  },
  async statements(id, from, to, cursor, at) {
    const c = await load(at, id), page = Number(cursor || 0), r = await ask(at, c, 'POST', '/seller/v1/settlements/filter', { page, size: 3 }, { filter: { paymentStartDate: dayStart(from, 'ID'), paymentEndDate: dayStart(to, 'ID') + DAY - 1, status: 'PAID' }, paging: { page, size: 3 } }), out = []
    for (const s of (r.content ?? []) as Row[]) {
      const items: Row[] = []; for (let n = 0; ; n++) { const x = (await ask(at, c, 'GET', `/seller/v1/settlements/${plain(s.settlementId)}/orderItems`, { page: n, size: 50 })).content; items.push(...x.orderItems); if (n + 1 >= (x.pageMetaData?.totalPage ?? 1)) break; need(n < 5, 'RANGE_TOO_LONG') }
      const adjustments = (await ask(at, c, 'GET', `/seller/v1/settlements/${plain(s.settlementId)}/adjustments`)).content.adjustments ?? []
      const rows = await new Db(at.env.DB).all('SELECT ext_line,ext_order FROM ext_line WHERE entity=? AND namespace=? AND shop=? AND ext_line IN (SELECT value FROM json_each(?))', c.entity, c.namespace, c.shop, JSON.stringify(items.map(i => String(i.orderItemNo)))), home = new Map(rows.map(x => [x.ext_line, x.ext_order]))
      out.push(settlement(s, items, adjustments, l => home.get(l) ?? l))
    }
    const more = page + 1 < (r.pageMetaData?.totalPage ?? 0); return { statements: out, cursor: more ? String(page + 1) : '', more }
  },
  async parcel(id, b, at) { return packed(await mine(at, await load(at, id), b)) },
  async ways(id, b, at) {
    const c = await load(at, id), items = await mine(at, c, b); need(items.every(i => String(i.product.type) === '1'), 'PRODUCT_TYPE')
    // Blibli bills more when goods for one buyer could share a package but do not, so that choice is made in its own Seller Center.
    const v = (await ask(at, c, 'GET', old + '/getCombineShipping', { businessPartnerCode: c.shop, orderItemNo: plain(b.lines[0].line) })).value ?? {}, ids = new Set(b.lines.map(l => l.line)); need(((v.combineShipping ?? []) as Row[]).every(x => ids.has(String(x.orderItemNo))), 'COMBINE_REVIEW')
    return [{ id: 'assigned', kind: 'assigned', place: String(items[0].pickupPoint?.name ?? ''), from: null, to: null }]
  },
  async arrange(id, b, way, at) { need(way === 'assigned', 'SHIP_METHOD', 400); const c = await load(at, id), r = await ask(at, c, 'POST', old + '/createPackage', { businessPartnerCode: c.shop }, { orderItemIds: b.lines.map(l => plain(l.line)) }); need(r?.value?.packageId, 'VENDOR_REFUSED') },
  async ready(id, b, at) {
    const c = await load(at, id), items = await mine(at, c, b), p = packed(items); need(p.state === 'arranged', 'PACK_FIRST'); const own = items.some(i => i.sellerDeliveryType === 'DROPSHIP'); need(!own || b.tracking, 'TRACKING', 400)
    await ask(at, c, 'POST', `/seller/v1/orders/regular/${plain(p.id)}/fulfill`, {}, own ? { awbNo: plain(b.tracking) } : {})
  },
  async label(id, b, at) { const c = await load(at, id), p = packed(await mine(at, c, b)); need(p.state !== 'cancelled', 'SOURCE_CANCELLED'); need(p.id && p.state !== 'open', 'PACK_FIRST'); return pdf((await ask(at, c, 'GET', `/seller/v1/orders/${plain(p.id)}/shippingLabel`)).content?.shippingLabel) },
  async offer(id, item, _variation, at) {
    const { x } = await price(at, await load(at, id), item), f = x.flags ?? {}
    return { title: String(x.variant.name ?? ''), price: minor(x.price.regular, 'IDR'), state: f.rejected || f.suspended || f.archived || !f.buyable ? 'off' : 'live', locked: f.priceUpdatable === false || x.price.sale !== x.price.regular, category: '' }
  },
  async publishPrice(id, item, _variation, amount, at) { const c = await load(at, id), { pp } = await stockOf(at, c, item); await ask(at, c, 'PUT', `/seller/v1/products/${plain(item)}`, { pickupPointCode: pp }, { price: { regular: amount, sale: amount } }) },
  /** Blibli has no "changed since" filter here, so every page is read in rounds. */
  async returns(id, cursor, at) {
    const c = await load(at, id), page = /^\d{1,4}$/.test(cursor) ? Number(cursor) : 0, l = ((await ask(at, c, 'GET', old + '/getReturnedOrderSummary', { businessPartnerCode: c.shop, page, size: 50 })).content ?? []) as Row[], more = l.length === 50
    return { returns: l.map((x): ExtReturn => ({ ext: plain(x.returnNo), order: plain(x.orderNo), status: String(x.returnStatusCode), ended: false, goods: true, at: Number(x.updatedDate) || Number(x.createdDate) || 0, lines: [{ line: plain(x.orderItemNo), item: '', variation: '', units: x.orderQuantity }] })), cursor: more ? String(page + 1) : '0', more }
  }
}
