// What to buy shows the units sold at a discount beside the sales it counts, also for a shelf that a promotion emptied.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

const day = (n: number) => new Date(Date.now() + 8 * 3600000 + n * 86400000).toISOString().slice(0, 10)

for (const [market, size, lang, word] of [['ID', undefined, 0, 'Terjual dengan diskon'], ['MY', small, 2, 'Sold at a discount']] as const) test(`[R036] ${market}: a buyer sees what a promotion sold out`, async () => {
  const p = await x.staff('buyer', market, '/staff', size), till = await x.staff('cashier', market, '/staff'), m = await x.staff('marketing', market, '/staff'), f = await x.staff('finance', market, '/staff'), sku = ((await view(p, 'catalogue')).items as Row[]).find(k => k.code === 'S02')!.id
  await setLang(p, lang); await p.goto(x.base + '/staff/transfers?part=reorder'); await p.getByRole('row').filter({ hasText: 'S02' }).waitFor(); assert.equal(await p.getByText(word, { exact: true }).count(), 0, 'no extra column while nothing sold at a discount')
  const d = await act(m, 'doc.save', { kind: 'promotion', subject: 'p', data: { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: day(-1), expires: day(20) } }); await act(m, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(f, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' })
  const shift = (await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 })).id, price = (n: number) => view(till, 'price?lines=' + encodeURIComponent(JSON.stringify([{ sku, qty: n }]))), n = (await price(1)).lines[0].free, total = (await price(n)).total; await act(till, 'pos.sale', { shift, lines: [{ sku, qty: n }], expect: total, tenders: [{ kind: 'cash', amount: total }] })
  await p.reload(); const row = p.getByRole('row').filter({ hasText: 'S02' }); await row.waitFor(); await p.getByText(word, { exact: true }).first().waitFor(); if (size) assert.match((await row.innerText()).replace(/\s+/g, ' '), new RegExp(`Sold 0 ${word} ${n} `)); await p.getByText(lang ? 'Sold out at a discount' : 'Habis terjual dengan diskon', { exact: true }).waitFor(); assert.match(await p.locator('main').innerText(), /Sela 30 ml S02 \(/); assert.equal(await p.getByText(lang ? 'Nothing needs buying' : 'Tidak ada yang perlu dibeli').count(), 0, 'an empty shelf is not enough stock'); assert.deepEqual(await sound(p, 'what to buy after a promotion'), []); await shot(p, market + '-cut')
})
