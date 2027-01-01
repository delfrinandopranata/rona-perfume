// A manager gives a return more time, and the list shows the new day.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/' + u)).json(), path)
const post = async (p: any, path: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([path, input]: any) => { const r = await fetch('/api/v1/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [path, input]); assert.equal(a.error, undefined, path + ' ' + JSON.stringify(a.error)); return a }
const words = [['Beri waktu lebih', 'Pilih tanggal setelah batas'], ['Beri lebih masa', 'Pilih tarikh selepas tempoh'], ['Give more time', 'Choose a day after']] as const, ahead = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

for (const [market, size, langs] of [['ID', undefined, [0]], ['MY', small, [1, 2]]] as const) test(`[R089] ${market}: a return gets more time`, async () => {
  const till = await x.staff('cashier', market, '/staff', size), p = await x.staff('manager', market, '/staff/returns', size), had = await view(till, 'staff/till'), at = had.shift?.location ?? had.tills[0].location, shift = had.shift?.id ?? (await post(till, 'staff/do/shift.open', { till: had.tills[0].id, float: 10000 })).id
  const k = ((await view(till, 'shop/catalogue?market=' + market)).items as Row[]).find(k => k.own && k.kind === 'bottle' && k.stock.some((s: Row) => s.store === at && s.level === 'ready'))!, lines = [{ sku: k.id, qty: 1 }], total = (await view(till, 'staff/price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total
  const sale = (await post(till, 'staff/do/pos.sale', { shift, lines, expect: total, tenders: [{ kind: 'cash', amount: total }] })).id, o = await view(till, 'staff/order?id=' + sale), rma = (await post(till, 'staff/do/rma.open', { order: sale, line: o.lines[0].id, qty: 1, reason: 'Unwanted', seal: 'sealed' })).id
  for (const [i, lang] of langs.entries()) {
    const w = words[lang], d = p.locator('dialog[open]').last(), day = d.locator('input[type=date]'), send = async () => { const r = p.waitForResponse((r: any) => r.url().includes('/do/rma.extend')); await d.locator('button[type=submit]').click(); return (await r).status() }
    await setLang(p, lang); await p.goto(x.base + '/staff/returns'); await p.getByText(o.number).waitFor(); assert.deepEqual(await sound(p, 'the list'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}more-${lang}-a.png` })
    await p.getByRole('button', { name: w[0] }).click(); await day.fill(ahead(3)); await d.locator('input:not([type=date]), textarea').last().fill('On a trip'); assert.equal(await send(), 409); await d.getByText(w[1]).waitFor(); assert.deepEqual(await sound(p, 'too early'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}more-${lang}-b.png` })
    await day.fill(ahead(30 + i)); assert.equal(await send(), 200); await d.waitFor({ state: 'detached' }); const due = ((await view(p, 'staff/returns')).items as Row[]).find(r => r.id === rma)!.due; assert(due > Date.now() + (28 + i) * 86400000)
  }
})
