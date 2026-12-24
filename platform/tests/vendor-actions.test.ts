// The five vendor clients for packing, labels, prices, names and returns. Requests and answers follow each vendor's published pages. Nothing here talks to a vendor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T0, refuses } from './rig.ts'
import { fresh, real, t } from './channel-rig.ts'
import { keep, net, pdf } from '../server/vendors/shared.ts'
import { Busy, Timeout } from '../server/adapters.ts'
import type { Bundle } from '../server/adapters.ts'
import type { Row } from '../server/core.ts'

const PDF = 'JVBERi0xLjQKJSVFT0Y='
interface Call { path: string; q: URLSearchParams; body: any; method: string }
/** A made-up vendor: the longest matching path end answers. */
async function set(route: string, answers: Record<string, (c: Call) => unknown>, m: 'ID' | 'MY' = 'ID') {
  await fresh(); Object.assign(t.env, { SHOPEE_PARTNER_ID: '1', SHOPEE_PARTNER_KEY: 'k', LAZADA_APP_KEY: 'a', LAZADA_APP_SECRET: 's', TIKTOK_APP_KEY: 'a', TIKTOK_APP_SECRET: 's', TIKTOK_SERVICE_ID: '1', BLIBLI_CLIENT_ID: 'a', BLIBLI_CLIENT_KEY: 'b', BLIBLI_SELLER_KEY: 'c', BLIBLI_USERNAME: 'd' })
  const id = t.w[m].conn[route], c = (await t.db.one('SELECT * FROM connection WHERE id=?', id))!, at = { env: t.env, now: T0 }, calls: Call[] = []; await t.db.batch([await keep(at, c, { access: 'A', refresh: 'R', cipher: 'C', accessUntil: T0 + 9e8, refreshUntil: T0 + 9e9, ref: '9' })])
  net.fetch = async (url, init) => {
    const u = new URL(String(url)), raw = String(init?.body ?? ''), type = String((init?.headers as any)?.['content-type'] ?? ''), body = !raw ? null : type.includes('json') ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw)), one = { path: u.pathname, q: u.searchParams, body, method: init?.method ?? 'GET' }
    const hit = Object.keys(answers).filter(k => u.pathname.endsWith(k)).sort((a, b) => b.length - a.length)[0]; if (!hit) throw new Error('unexpected ' + u.pathname); calls.push(one); const a = answers[hit](one); return a instanceof Response ? a : new Response(JSON.stringify(a))
  }
  return { id, at, calls, v: real[c.provider]!, last: (p: string) => calls.filter(x => x.path.endsWith(p)).at(-1)! }
}
const b = (ext: string, lines: Bundle['lines'], tracking = ''): Bundle => ({ ext, lines, tracking })

const spOrder = (o: Row = {}, packs: Row[] = [{ package_number: 'PK1', item_list: [{ item_id: 11, model_id: 0, model_quantity: 2 }] }]) => ({ response: { order_list: [{ order_sn: 'S1', order_status: 'READY_TO_SHIP', package_list: packs, ...o }] } })
const spLines = [{ line: '7', item: '11', variation: '', units: 2 }]
test('R072 Shopee: package, pickup times, arranging with the named fields only, and the already shipped refusal', async () => {
  let status = 'LOGISTICS_READY', tracking = '', needs: Row = { pickup: ['address_id', 'pickup_time_id'], dropoff: ['sender_real_name'] }
  const s = await set('shopee-id', { '/get_order_detail': () => spOrder(), '/get_package_detail': () => ({ response: { package_list: [{ package_number: 'PK1', fulfillment_status: status, tracking_number: tracking }] } }), '/get_shipping_parameter': () => ({ response: { info_needed: needs, pickup: { address_list: [{ address_id: 5, address: 'Jl. A', city: 'Jakarta', time_slot_list: [{ date: 1765339200, pickup_time_id: 'T1' }] }] }, dropoff: { branch_list: [{ branch_id: 3, address: 'B' }] } } }), '/ship_order': () => ({}) }), x = b('S1', spLines)
  assert.deepEqual(await s.v.parcel!(s.id, x, s.at), { id: 'PK1', state: 'open', tracking: '' }); const w = await s.v.ways!(s.id, x, s.at); assert.deepEqual(w.map(i => i.id), ['pickup/5/T1'])
  await s.v.arrange!(s.id, x, w[0].id, s.at); assert.deepEqual(s.last('/ship_order').body, { order_sn: 'S1', package_number: 'PK1', pickup: { address_id: 5, pickup_time_id: 'T1' } })
  needs = { dropoff: [] }; assert.deepEqual((await s.v.ways!(s.id, x, s.at)).map(i => i.id), ['dropoff']); await s.v.arrange!(s.id, x, 'dropoff', s.at); assert.deepEqual(s.last('/ship_order').body.dropoff, {})
  status = 'LOGISTICS_REQUEST_CREATED'; tracking = 'T9'; assert.deepEqual(await s.v.parcel!(s.id, x, s.at), { id: 'PK1', state: 'arranged', tracking: 'T9' }); status = 'SOMETHING_NEW'; assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'unknown')
})
test('R072 Shopee: a split order, other goods and a cancelled order never reach arranging', async () => {
  let o = spOrder({}, [{ package_number: 'A', item_list: [] }, { package_number: 'B', item_list: [] }]); const s = await set('shopee-id', { '/get_order_detail': () => o }), x = b('S1', spLines); await refuses(s.v.parcel!(s.id, x, s.at), 'PACKAGE_REVIEW')
  o = spOrder({}, [{ package_number: 'A', item_list: [{ item_id: 11, model_id: 0, model_quantity: 3 }] }]); await refuses(s.v.parcel!(s.id, x, s.at), 'PACKAGE_REVIEW'); o = spOrder({ order_status: 'IN_CANCEL' }); assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'cancelled'); await refuses(s.v.arrange!(s.id, x, 'dropoff', s.at), 'SOURCE_CANCELLED')
})
test('R072 Shopee label: made once, waited for, and only a real PDF is accepted', async () => {
  let state = '', made = 0, out: () => Response = () => new Response(Uint8Array.from(atob(PDF), c => c.charCodeAt(0))); const one = (r: Row) => ({ response: { result_list: [r] } })
  const s = await set('shopee-id', { '/get_order_detail': () => spOrder(), '/get_package_detail': () => ({ response: { package_list: [{ fulfillment_status: 'LOGISTICS_REQUEST_CREATED', tracking_number: 'T9' }] } }), '/get_shipping_document_parameter': () => one({ suggest_shipping_document_type: 'THERMAL_AIR_WAYBILL' }), '/create_shipping_document': () => { made++; state = 'PROCESSING'; return one({}) }, '/get_shipping_document_result': () => one({ status: state }), '/download_shipping_document': () => out() }), x = b('S1', spLines)
  await assert.rejects(s.v.label!(s.id, x, s.at), Busy); await assert.rejects(s.v.label!(s.id, x, s.at), Busy); assert.equal(made, 1); assert.equal(s.last('/create_shipping_document').body.order_list[0].tracking_number, 'T9'); state = 'READY'; assert.deepEqual(await s.v.label!(s.id, x, s.at), { pdf: PDF })
  out = () => new Response('{"error":"logistics.x"}'); await refuses(s.v.label!(s.id, x, s.at), 'VENDOR_REFUSED'); out = () => new Response('<html>'); await refuses(s.v.label!(s.id, x, s.at), 'LABEL_FORMAT')
})
test('R070 Shopee: exact sen, a price refused inside a success answer, a name, and returns without buyer details', async () => {
  let fail: Row[] = []; const s = await set('shopee-my', { '/update_price': () => ({ response: { success_list: fail.length ? [] : [{ model_id: 2 }], failure_list: fail } }), '/update_item': () => ({ response: {} }), '/get_item_base_info': () => ({ response: { item_list: [{ item_id: 11, item_name: 'Pagi', item_status: 'NORMAL', category_id: 4 }] } }), '/get_model_list': () => ({ response: { model: [{ model_id: 2, price_info: [{ original_price: 119.05 }], has_promotion: true }] } }), '/get_return_list': () => ({ response: { more: true, return: [{ return_sn: 'R1', order_sn: 'S1', status: 'REQUESTED', return_solution: 0, update_time: 5, user: { username: 'buyer-x' }, item: [{ item_id: 11, model_id: 2, amount: 1 }] }] } }) }, 'MY')
  assert.deepEqual(await s.v.offer!(s.id, '11', '2', s.at), { title: 'Pagi', price: 11905, state: 'live', locked: true, category: '4' }); await s.v.publishPrice!(s.id, '11', '2', 11905, s.at); assert.deepEqual(s.last('/update_price').body, { item_id: 11, price_list: [{ model_id: 2, original_price: 119.05 }] }); fail = [{ model_id: 2, failed_reason: 'x' }]; await refuses(s.v.publishPrice!(s.id, '11', '2', 1, s.at), 'VENDOR_REFUSED')
  await s.v.publishTitle!(s.id, '11', 'Rona Pagi', s.at); assert.deepEqual(s.last('/update_item').body, { item_id: 11, item_name: 'Rona Pagi' })
  const r = await s.v.returns!(s.id, '', s.at); assert.deepEqual([r.more, r.returns[0].goods, r.returns[0].lines[0].item, JSON.stringify(r).includes('buyer-x')], [true, true, '11', false]); await s.v.returns!(s.id, r.cursor, s.at); assert.equal(s.last('/get_return_list').q.get('page_no'), '1')
})

const lz = [{ line: '1', item: '9', variation: '8', units: 1 }, { line: '2', item: '9', variation: '8', units: 1 }], lzItem = (n: number, status: string, o: Row = {}) => ({ order_item_id: n, status, package_id: '', tracking_code: '', ...o })
test('R075 Lazada: carrier choice, pack, one failed item is not success, ready to ship and label', async () => {
  let items = [lzItem(1, 'pending'), lzItem(2, 'pending'), lzItem(3, 'canceled')], codes = ['0', '0'], type = 'TFS'; const ok = (data: Row) => ({ code: '0', result: { success: true, data } })
  const s = await set('lazada-id', { '/order/items/get': () => ({ code: '0', data: items }), '/order/shipment/providers/get': () => ok({ shipping_allocate_type: type }), '/order/fulfill/pack': () => ok({ pack_order_list: [{ order_id: 77, order_item_list: codes.map((c, i) => ({ order_item_id: i + 1, item_err_code: c })) }] }), '/order/package/rts': () => ok({ packages: [{ package_id: 'FP1', item_err_code: '0' }] }), '/order/package/document/get': () => ok({ file: PDF, doc_type: 'PDF' }) }), x = b('77', lz)
  assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'open'); const w = await s.v.ways!(s.id, x, s.at); assert.equal(w[0].id, 'assigned/TFS'); type = 'NTFS'; assert.deepEqual(await s.v.ways!(s.id, x, s.at), []); type = 'TFS'
  await s.v.arrange!(s.id, x, w[0].id, s.at); assert.deepEqual(JSON.parse(s.last('/order/fulfill/pack').body.packReq), { pack_order_list: [{ order_id: 77, order_item_list: [1, 2] }], delivery_type: 'dropship', shipping_allocate_type: 'TFS' }); codes = ['0', '125']; await refuses(s.v.arrange!(s.id, x, w[0].id, s.at), 'VENDOR_REFUSED')
  await refuses(s.v.ready!(s.id, x, s.at), 'PACK_FIRST'); items = [lzItem(1, 'packed', { package_id: 'FP1', tracking_code: 'L9' }), lzItem(2, 'packed', { package_id: 'FP1', tracking_code: 'L9' })]; assert.deepEqual(await s.v.parcel!(s.id, x, s.at), { id: 'FP1', state: 'arranged', tracking: 'L9' }); await s.v.ready!(s.id, x, s.at); assert.deepEqual(await s.v.label!(s.id, x, s.at), { pdf: PDF })
  items = [lzItem(1, 'packed', { package_id: 'FP1' }), lzItem(2, 'pending')]; assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'unknown'); items = [lzItem(1, 'canceled'), lzItem(2, 'pending')]; assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'cancelled')
})
test('R074 Lazada: price markup, no name change, and a cancellation is not a return', async () => {
  const s = await set('lazada-my', { '/product/price_quantity/update': () => ({ code: '0' }), '/product/item/get': () => ({ code: '0', data: { attributes: { name: 'Pagi' }, primary_category: 5, skus: [{ SkuId: 8, price: 119.5, special_price: 0, Status: 'active' }] } }), '/reverse/getreverseordersforseller': () => ({ code: '0', result: { success: true, total: 1, items: [{ request_type: 'CANCEL', reverse_order_id: 1, trade_order_id: 77, reverse_order_lines: [] }, { request_type: 'RETURN', reverse_order_id: 2, trade_order_id: 77, reverse_order_lines: [{ trade_order_line_id: 1, reverse_status: 'REQUEST_INITIATE', refund_amount: 500 }] }] } }) }, 'MY')
  await s.v.publishPrice!(s.id, '9', '8', 11950, s.at); assert.equal(s.last('/update').body.payload, '<Request><Product><Skus><Sku><ItemId>9</ItemId><SkuId>8</SkuId><Price>119.50</Price></Sku></Skus></Product></Request>'); await refuses(s.v.publishPrice!(s.id, '9<x>', '8', 1, s.at), 'VENDOR_ID'); assert.equal((await s.v.offer!(s.id, '9', '8', s.at)).price, 11950); assert.equal(s.v.publishTitle, undefined)
  const r = await s.v.returns!(s.id, '', s.at); assert.deepEqual(r.returns.map(x => [x.ext, x.lines[0].line, 'refund_amount' in x]), [['2', '1', false]])
})

const tk = [{ line: '1', item: '9', variation: '8', units: 1 }]
test('R077 TikTok Shop and Tokopedia: time slots, handover, label address, and seller shipping stays manual', async () => {
  let p: Row = { package_status: 'TO_FULFILL', shipping_type: 'TIKTOK', order_line_item_ids: ['1'], tracking_number: '' }; const ok = (data: Row) => ({ code: 0, data })
  const s = await set('tokopedia-id', { '/order/202507/orders': () => ok({ orders: [{ id: '57', status: 'AWAITING_SHIPMENT', line_items: [{ id: '1', package_id: 'G1' }, { id: '2', package_id: 'G2' }] }] }), '/packages/G1': () => ok(p), '/handover_time_slots': () => ok({ can_pickup: true, can_drop_off: true, pickup_slots: [{ start_time: 100, end_time: 200, avaliable: true }, { start_time: 300, end_time: 400, avaliable: false }] }), '/ship': () => ok({}), '/shipping_documents': () => ok({ doc_url: 'https://files.example/label.pdf' }) }), x = b('57', tk)
  assert.deepEqual((await s.v.ways!(s.id, x, s.at)).map(w => w.id), ['pickup/100/200', 'dropoff']); await s.v.arrange!(s.id, x, 'pickup/100/200', s.at); assert.deepEqual(s.last('/ship').body, { handover_method: 'PICKUP', pickup_slot: { start_time: 100, end_time: 200 } }); await s.v.arrange!(s.id, x, 'dropoff', s.at); assert.deepEqual(s.last('/ship').body, { handover_method: 'DROP_OFF' }); await refuses(s.v.arrange!(s.id, x, 'pickup/200/100', s.at), 'SHIP_METHOD')
  p = { ...p, package_status: 'PROCESSING', tracking_number: 'J9' }; assert.deepEqual(await s.v.parcel!(s.id, x, s.at), { id: 'G1', state: 'arranged', tracking: 'J9' }); assert.deepEqual(await s.v.label!(s.id, x, s.at), { url: 'https://files.example/label.pdf' })
  p = { ...p, shipping_type: 'SELLER' }; await refuses(s.v.ways!(s.id, x, s.at), 'SELLER_SHIPPING'); await refuses(s.v.arrange!(s.id, x, 'dropoff', s.at), 'SELLER_SHIPPING'); p = { ...p, order_line_item_ids: ['1', '2'] }; await refuses(s.v.parcel!(s.id, x, s.at), 'PACKAGE_REVIEW')
})
test('R077 TikTok Shop: price with its currency, name, and only goods that come back open a return', async () => {
  const s = await set('tiktok-my', { '/prices/update': () => ({ code: 0 }), '/partial_edit': () => ({ code: 0, data: {} }), '/products/9': () => ({ code: 0, data: { title: 'Pagi', status: 'ACTIVATE', audit: { status: 'AUDITING' }, skus: [{ id: '8', price: { currency: 'MYR', sale_price: '119.50' } }] } }), '/returns/search': () => ({ code: 0, data: { next_page_token: 'n', return_orders: [{ return_id: 'R1', order_id: '57', return_type: 'REFUND', return_status: 'RETURN_OR_REFUND_REQUEST_PENDING', update_time: 9, return_line_items: [{ order_line_item_id: '1' }] }] } }) }, 'MY')
  await s.v.publishPrice!(s.id, '9', '8', 11950, s.at); assert.deepEqual(s.last('/prices/update').body, { skus: [{ id: '8', price: { amount: '119.50', currency: 'MYR' } }] }); await s.v.publishTitle!(s.id, '9', 'Rona Pagi', s.at); assert.deepEqual(s.last('/partial_edit').body, { title: 'Rona Pagi' }); const o = await s.v.offer!(s.id, '9', '8', s.at); assert.deepEqual([o.price, o.state], [11950, 'review'])
  const r = await s.v.returns!(s.id, '', s.at); assert.deepEqual([r.returns[0].goods, r.more, JSON.parse(r.cursor).next], [false, true, 'n'])
})

const bl = [{ line: '501', item: 'RON-60001-00001-00001', variation: '', units: 1 }], blItem = (status: string, o: Row = {}) => ({ order: { id: '50', itemId: '501', itemStatus: status }, product: { type: '1' }, flag: { packageCreated: false }, logistic: {}, sellerDeliveryType: 'PICKUP', ...o })
test('R083 Blibli: package, own-carrier number, label, and orders that could share a package wait', async () => {
  let item = blItem('FP'), share: Row[] = []; const s = await set('blibli-id', { '/orders/packages/filter': () => ({ content: [{ packageId: item.flag.packageCreated ? 'BP1' : 'TMP', orderItems: [item] }] }), '/getCombineShipping': () => ({ value: { combineShipping: share } }), '/createPackage': () => ({ value: { packageId: 'BP1' } }), '/fulfill': () => new Response(null, { status: 204 }), '/shippingLabel': () => ({ content: { shippingLabel: PDF } }) }), x = b('50', bl)
  assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'open'); assert.equal((await s.v.ways!(s.id, x, s.at))[0].id, 'assigned'); share = [{ orderItemNo: '501' }, { orderItemNo: '777' }]; await refuses(s.v.ways!(s.id, x, s.at), 'COMBINE_REVIEW'); await s.v.arrange!(s.id, x, 'assigned', s.at); assert.deepEqual(s.last('/createPackage').body, { orderItemIds: ['501'] })
  item = blItem('FP', { flag: { packageCreated: true } }); assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'arranged'); await s.v.ready!(s.id, x, s.at); assert.deepEqual(s.last('/fulfill').body, {}); item = { ...item, sellerDeliveryType: 'DROPSHIP' }; await refuses(s.v.ready!(s.id, x, s.at), 'TRACKING'); await s.v.ready!(s.id, { ...x, tracking: 'AWB1' }, s.at); assert.deepEqual(s.last('/fulfill').body, { awbNo: 'AWB1' }); assert.deepEqual(await s.v.label!(s.id, x, s.at), { pdf: PDF })
  item = blItem('FP', { product: { type: '2' } }); await refuses(s.v.ways!(s.id, x, s.at), 'PRODUCT_TYPE'); item = blItem('X'); assert.equal((await s.v.parcel!(s.id, x, s.at)).state, 'cancelled')
})
test('a paused answer is unknown, and only a PDF counts as a label', async () => {
  const s = await set('tiktok-id', { '/order/202507/orders': () => new Response('', { status: 503 }) }); await assert.rejects(s.v.parcel!(s.id, b('57', tk), s.at), Timeout); assert.throws(() => pdf('PGh0bWw+'), /LABEL_FORMAT|Fail/); assert.deepEqual(pdf(PDF), { pdf: PDF })
})
