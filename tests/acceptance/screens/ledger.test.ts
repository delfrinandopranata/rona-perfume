// The movements of a lot: why the units moved in the reader's language, the typed words, and the way to the order.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size, words] of [['ID', undefined, ['Diserahkan', 'Dipindahkan dengan tangan']], ['MY', small, ['Diserahkan', 'Dipindahkan secara manual']]] as const) test(`[R041] ${market}: a lot's movements say why and lead to the order`, async () => {
  const till = await x.staff('cashier', market, '/staff'), ware = await x.staff('warehouse', market, '/staff'), boss = await x.staff('manager', market, '/staff', size)
  const sku = ((await view(till, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!.id, lines = [{ sku, qty: 1 }], shift = (await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 })).id, price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total, s = await act(till, 'pos.sale', { shift, lines, expect: price, tenders: [{ kind: 'cash', amount: price }] }), o = await view(till, 'order?id=' + s.id)
  const lot = ((await view(boss, 'order?id=' + s.id)).holds as Row[])[0]!; await act(ware, 'stock.move', { lot: lot.lot, location: lot.location, qty: 1, from: 'available', to: 'damaged', reason: 'Dropped on the floor' })
  await setLang(boss, market === 'ID' ? 0 : 1); await boss.goto(`${x.base}/staff/lots/${lot.lot}?part=trace`); const list = boss.getByRole('table').last(), row = (text: string) => list.getByRole('row').filter({ hasText: text }).first(); await row(words[0]).waitFor()
  await row(words[1] + ': Dropped on the floor').waitFor(); assert.deepEqual(await sound(boss, 'movements of a lot'), []); if (process.env.SHOTS) await boss.screenshot({ path: `${process.env.SHOTS}${market}-ledger.png`, fullPage: true })
  await row(words[0]).getByRole('link', { name: o.number }).click(); await boss.waitForURL('**/staff/orders/' + s.id)
})
