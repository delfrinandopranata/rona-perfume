// Vendor clients against the vendors' own published examples, and against made-up answers. Nothing here talks to a vendor.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sign as lazadaSign, feeKind, order as lazadaOrder, payouts } from '../server/vendors/lazada.ts'
import { sign as tiktokSign, tiktok, order as tiktokOrder, payout } from '../server/vendors/tiktok.ts'
import { escrow, order as shopeeOrder, shopee } from '../server/vendors/shopee.ts'
import { orders as blibliOrders, settlement } from '../server/vendors/blibli.ts'
import { advance, balance, call, minor, net, parse, setting, window } from '../server/vendors/shared.ts'
import { Busy, Timeout } from '../server/adapters.ts'
import { Fail } from '../server/core.ts'

const env = (x: Record<string, string>) => x as any
const sum = (l: { amount: number }[]) => l.reduce((a, x) => a + x.amount, 0)

test('Lazada signature matches the example on its signature page', async () => {
  assert.equal(await lazadaSign('helloworld', '/order/get', { app_key: '123456', access_token: 'test', timestamp: '1517820392000', sign_method: 'sha256', order_id: '1234' }), '4190D32361CFB9581350222F345CB77F3B19F0E31D162316848A2C1FFD5FAB4A')
})
test('TikTok Shop signature matches the example on its signing page', async () => {
  assert.equal(await tiktokSign('e59af819cc', '/authorization/202309/shops', { app_key: '29a39d', timestamp: '1623812664' }), 'b596b73e0cc6de07ac26f036364178ab16b0a907af13d43f0a0cd2345f582dc8')
})
test('TikTok Shop notification matches the example on its webhook page, and one changed byte is refused', async () => {
  const raw = '{"type":1,"tts_notification_id":"7380066284010030890","shop_id":"7495540735365777507","timestamp":1718305585,"data":{"is_on_hold_order":true,"order_id":"576653688135258178","order_status":"UNPAID","update_time":1718305585}}'
  const h = new Headers({ authorization: '5dec0f11ec2f6783b8deee53c9ffbf8d024302f7c7e7fa55a35d17629031ac05' }), at = { env: env({ TIKTOK_APP_KEY: 'abcdef', TIKTOK_APP_SECRET: '123' }), now: 0 }
  assert.equal(await tiktok.authentic!('ID', raw, h, at), true); assert.equal(await tiktok.authentic!('ID', raw + ' ', h, at), false)
})
test('money is exact in both currencies and never rounded', () => {
  assert.equal(minor('12.50', 'MYR'), 1250); assert.equal(minor(12.5, 'MYR'), 1250); assert.equal(minor('-0.01', 'MYR'), -1); assert.equal(minor('389000.00', 'IDR'), 389000)
  for (const [v, c] of [['1.005', 'MYR'], ['1.5', 'IDR'], ['1,000', 'IDR'], ['', 'IDR'], ['1e3', 'IDR']]) assert.throws(() => minor(v, c), Fail)
})
test('long vendor ids stay exact and broken answers are unknown, not empty', () => {
  assert.equal(parse('{"id":7495540735365777507}').id, '7495540735365777507'); assert.throws(() => parse('<html>'), Timeout)
})
test('a call separates slow down, unknown and refused', async () => {
  const was = net.fetch
  try {
    net.fetch = async () => new Response('', { status: 429 }); await assert.rejects(call('https://x.test'), Busy)
    net.fetch = async () => new Response('', { status: 502 }); await assert.rejects(call('https://x.test'), Timeout)
    net.fetch = async () => new Response('', { status: 302 }); await assert.rejects(call('https://x.test'), Timeout)
    net.fetch = async () => { throw new Error('reset') }; await assert.rejects(call('https://x.test'), Timeout)
  } finally { net.fetch = was }
})
test('a market app is used before the shared one', () => {
  const e = env({ LAZADA_APP_KEY: 'both', LAZADA_APP_KEY_MY: 'my' }); assert.equal(setting(e, 'LAZADA_APP_KEY', 'MY'), 'my'); assert.equal(setting(e, 'LAZADA_APP_KEY', 'ID'), 'both')
  assert.deepEqual(shopee.missing!({ env: env({}), now: 0 }, 'ID'), ['SHOPEE_PARTNER_ID', 'SHOPEE_PARTNER_KEY'])
})
test('polling windows overlap and never skip time', () => {
  const day = 86400000, a = window('', 100 * day, 14 * day, day); assert.deepEqual([a.from, a.to], [99 * day, 100 * day])
  const b = window(advance(a, ''), 130 * day, 14 * day, day); assert.equal(b.from, 100 * day - 300000); assert.equal(b.to, b.from + 14 * day)
  assert.deepEqual(window(advance(b, 'n2'), 200 * day, 14 * day, day), { from: b.from, to: b.to, next: 'n2' })
})
const sp = (o: object = {}, i: object = {}) => shopeeOrder({ order_sn: 'S1', region: 'MY', currency: 'MYR', order_status: 'READY_TO_SHIP', update_time: 5, item_list: [{ item_id: 1, model_id: 2, order_item_id: 3, model_quantity_purchased: 2, model_discounted_price: 119, ...i }], ...o }, 'MY')
test('Shopee orders: normal, wrong market, unknown state, bundle price and platform stock', () => {
  assert.equal(sp().hold, undefined); assert.equal(sp().lines[0].amount, 11900); assert.equal(sp().lines[0].units, 2)
  assert.equal(sp({ region: 'ID' }).hold, 'MARKET_MISMATCH'); assert.equal(sp({ order_status: 'SOMETHING' }).hold, 'STATUS_UNKNOWN'); assert.equal(sp({}, { model_discounted_price: 0 }).hold, 'PRICE_MISSING'); assert.equal(sp({ fulfillment_flag: 'fulfilled_by_shopee' }).hold, 'PLATFORM_WAREHOUSE'); assert.equal(sp({ order_status: 'CANCELLED' }).lines[0].status, 'cancelled')
})
test('Shopee escrow: platform voucher money is not counted twice and a gap stays visible', () => {
  const i = { original_cost_of_goods_sold: 100, original_shopee_discount: 0, shopee_discount: 0, seller_return_refund: 0, voucher_from_seller: 5, voucher_from_shopee: 10, commission_fee: 6, service_fee: 2, buyer_paid_shipping_fee: 4, actual_shipping_fee: 4 }
  const s = escrow('S1', 1765339200, 87, i, 'MY'); assert.equal(sum(s.lines), s.declared); assert.equal(s.lines.some(l => l.kind === 'unclassified'), false)
  const t = escrow('S1', 1765339200, 87.01, i, 'MY'); assert.equal(t.lines.find(l => l.kind === 'unclassified')?.amount, 1)
})
test('Lazada items: each unit has its own state', () => {
  const o = lazadaOrder('L1', [{ order_item_id: 1, product_id: 9, sku_id: 8, status: 'pending', item_price: 389000, updated_at: '2026-12-10T10:00:00+07:00', is_fbl: 0 }, { order_item_id: 2, product_id: 9, sku_id: 8, status: 'canceled', item_price: 389000, updated_at: '1414548487000', is_fbl: 0 }, { order_item_id: 3, status: 'unpaid' }], 'ID')
  assert.equal(o.hold, undefined); assert.deepEqual(o.lines.map(l => l.status), ['new', 'cancelled']); assert.equal(o.lines[1].revision, 1414548487)
  assert.equal(lazadaOrder('L1', [{ order_item_id: 1, product_id: 9, sku_id: 8, status: 'returned', item_price: 1, updated_at: '' }], 'ID').hold, 'RETURN_REVIEW')
})
test('Lazada fees need the number and the name to agree', () => {
  assert.equal(feeKind({ fee_type: '3', fee_name: 'Payment Fee' }), 'service_fee'); assert.equal(feeKind({ fee_type: '3', fee_name: 'Other' }), 'lazada:3'); assert.equal(feeKind({ fee_type: '999', fee_name: 'Payment Fee' }), 'lazada:999')
})
test('Lazada payout compares lines with the declared balance and stops when two could match', () => {
  const rows = [{ statement: '01 Dec 2026 - 07 Dec 2026', order_no: 'L1', orderItem_no: '1', fee_type: '13', fee_name: 'Item Price Credit', amount: '100.00' }, { statement: '01 Dec 2026 - 07 Dec 2026', order_no: 'L1', orderItem_no: '1', fee_type: '16', transaction_type: 'Commission', amount: '-5.01' }]
  const paid = { statement_number: 'MY1', created_at: '2026-12-08 00:00:00', opening_balance: '0.00', closing_balance: '95.00' }, [s] = payouts(rows, [paid], 'MY')
  assert.equal(s.declared, 9500); assert.equal(s.lines.find(l => l.kind === 'unclassified')?.amount, 1); assert.throws(() => payouts(rows, [paid, { ...paid, statement_number: 'MY2' }], 'MY'), Fail)
})
const tk = (o: object = {}) => tiktokOrder({ id: '57', status: 'AWAITING_SHIPMENT', fulfillment_type: 'FULFILLMENT_BY_SELLER', commerce_platform: 'TOKOPEDIA', update_time: 9, line_items: [{ id: '1', product_id: '2', sku_id: '3', original_price: '389000', seller_discount: '9000', platform_discount: '5000', currency: 'IDR' }], ...o }, 'ID')
test('TikTok Shop and Tokopedia keep their own names; an unknown storefront gets none', () => {
  assert.equal(tk().origin, 'tokopedia'); assert.equal(tk({ commerce_platform: 'TIKTOK_SHOP' }).origin, 'tiktok'); assert.equal(tk({ commerce_platform: undefined }).origin, ''); assert.equal(tk({ commerce_platform: 'NEW' }).origin, '')
  assert.equal(tk().lines[0].amount, 380000); assert.equal(tk({ is_sample_order: true }).hold, 'SAMPLE_ORDER'); assert.equal(tk({ fulfillment_type: 'FULFILLMENT_BY_DILAYANI_TOKOPEDIA' }).hold, 'PLATFORM_WAREHOUSE')
})
test('TikTok Shop statement splits fees once and keeps reserves apart', () => {
  const s = payout({ id: '9', statement_time: 1765339200, settlement_amount: '80.00' }, [
    { type: 'ORDER', order_id: '57', revenue_amount: '100.00', shipping_cost_amount: '-4.00', fee_tax_amount: '-11.00', revenue_breakdown: { subtotal_before_discount_amount: '110.00', seller_discount_amount: '-10.00' }, fee_tax_breakdown: { fee: { platform_commission_amount: '-6.00', affiliate_commission_amount: '-3.00', transaction_fee_amount: '-1.00' }, tax: { sst_amount: '-1.00' } } },
    { type: 'RESERVE', associated_order_id: '57', reserve_amount: '-5.00' }], 'MY')
  assert.equal(sum(s.lines), 8000); const of = (k: string) => s.lines.find(l => l.kind === k)?.amount
  assert.deepEqual([of('item_gross'), of('commission'), of('affiliate_fee'), of('service_fee'), of('tax'), of('carrier_fee'), of('reserve'), of('unclassified')], [10000, -600, -300, -100, -100, -400, -500, undefined])
})
const bl = (o: object = {}, i: object = {}) => ({ orderItems: [{ order: { id: 'B1', itemId: 'I1', itemStatus: 'FP', quantity: 1, ...o }, product: { blibliSku: 'RON-60001-00001-00001', finalPrice: 389000 }, pickupPoint: { code: 'PP-1' }, flag: {}, ...i }] })
test('Blibli packages in any order give the same order, and items in fraud check wait', () => {
  const a = bl(), b = bl({ itemId: 'I2' }), flat = (x: any) => blibliOrders(x)[0].lines.map(l => l.line).sort()
  assert.deepEqual(flat([a, b]), flat([b, a, a])); assert.equal(blibliOrders([bl({ itemStatus: 'C' })]).length, 0); assert.deepEqual(blibliOrders([bl({ itemStatus: 'X' })])[0].lines.map(l => [l.status, l.revision]), [['cancelled', 2]]); assert.equal(blibliOrders([bl({ itemStatus: 'ZZ' })])[0].hold, 'STATUS_UNKNOWN')
})
test('Blibli settlement books charges as deductions whichever sign they carry', () => {
  const s = settlement({ settlementId: 'ST1', totalPayment: 370000, paymentDate: 1765339200000 }, [{ orderItemNo: 'I1', sales: 389000, commission: 15000, transactionFee: -4000 }], [], () => 'B1')
  assert.equal(sum(s.lines), 370000); assert.equal(s.lines[0].order, 'B1'); assert.equal(s.lines.some(l => l.kind === 'unclassified'), false)
})
test('a statement never hides what its lines do not explain', () => { assert.deepEqual(balance([{ order: 'a', line: '', kind: 'item_gross', amount: 10 }], 9), [{ order: 'a', line: '', kind: 'item_gross', amount: 10 }, { order: 'none', line: '', kind: 'unclassified', amount: -1 }]) })
