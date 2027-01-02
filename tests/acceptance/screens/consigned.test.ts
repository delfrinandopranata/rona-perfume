// Goods of a supplier on the screens: how long they can still go back, terms that came late, and what a settlement pays for, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R028] ${market}: consigned goods show their last day to go back, take late terms, and are paid with a list for the supplier`, async () => {
  const buyer = await x.staff('buyer', market, '/staff', size), money = await x.staff('finance', market, '/staff', size), boss = await x.staff('manager', market, '/staff', size), w = await x.staff('warehouse', market, '/staff'), safety = await x.staff('safety', market, '/staff'), till = await x.staff('cashier', market, '/staff')
  for (const p of [buyer, money, boss]) await setLang(p, 2)
  const agreed = async (by: any, who: any, kind: string, subject: string, data: Row) => { const d = await act(by, 'doc.save', { kind, subject, data }); await act(by, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(who, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }) }
  const at = (await view(boss, 'me')).grants[0].location, sku = ((await view(boss, 'catalogue')).items as Row[]).find(k => k.code === 'P01')!, supplier = ((await view(buyer, 'purchasing')).suppliers as Row[]).find(s => s.house === sku.house || s.house === sku.house_id) ?? (await view(buyer, 'purchasing')).suppliers[0]
  // The shelf first empties of older bottles, so the sale below takes one of the supplier's.
  for (const l of ((await view(safety, 'lots?q=')).items as Row[]).filter(l => l.sku === sku.id && l.state === 'released')) await act(safety, 'lot.hold', { id: l.id, reason: 'Aside' })
  const lot = await act(w, 'lot.receive', { location: at, sku: sku.id, code: 'KON-1', ownership: 'consignment', supplier: supplier.id, unit_cost: 50000, expiry: '2030-01-01', good: 5, damaged: 0 }); await agreed(w, safety, 'authenticity', lot.id, { packaging: 'match', lot_evidence: 'Photo', provenance: 'Invoice', expiry_checked: true }); await act(safety, 'lot.release', { id: lot.id, reason: 'Checked' })
  const row = (p: any) => p.locator('main tbody tr').filter({ hasText: 'KON-1' }).first()
  await buyer.goto(x.base + '/staff/partners?part=consignment'); await row(buyer).getByText('Came without terms').waitFor(); await agreed(buyer, money, 'consignment', supplier.id, { commission_basis: 'share', commission_bp: 3000, return_days: 10, evidence: ['Signed terms'], expires: '2031-01-01' })
  await row(buyer).getByRole('button', { name: /^Use the current terms/ }).click(); const ask = buyer.locator('dialog[open]').last(); await ask.getByText('Units already sold stay').waitFor(); await ask.locator('button[type=submit]').click(); await row(buyer).getByText(/^Send back by/).last().waitFor(); assert.equal(await row(buyer).getByRole('button').count(), 0); assert.deepEqual(await sound(buyer, 'the goods still here'), []); await shot(buyer, market + '-here')
  // A manager is told on the start page, and finds the list without any amount.
  await boss.goto(x.base + '/staff'); await boss.getByRole('link', { name: /Consigned goods that soon can no longer go back/ }).click(); await row(boss).waitFor(); assert.equal(await boss.getByText('Earlier settlements').count(), 0); assert.equal(await boss.locator('main').getByRole('button', { name: /^See the details/ }).count(), 0); assert.deepEqual(await sound(boss, 'the list of a manager'), [])
  const sh = await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 }), lines = [{ sku: sku.id, qty: 2 }], price = (await view(till, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))).total; await act(till, 'pos.sale', { shift: sh.id, lines, expect: price, tenders: [{ kind: 'cash', amount: price }] })
  await money.goto(x.base + '/staff/partners?part=consignment'); await money.getByRole('button', { name: /^See the details/ }).first().click(); const d = money.locator('dialog[open]').last(); await d.getByText('KON-1').waitFor(); await d.getByText('2 sold').waitFor(); await d.getByText('Rona commission').first().waitFor(); assert.deepEqual(await sound(money, 'what the next settlement pays for'), []); await shot(money, market + '-items')
  const [file] = await Promise.all([money.waitForEvent('download'), d.getByRole('button', { name: 'Download for the supplier (CSV)' }).click()]), text = String(readFileSync(await file.path())); assert.match(text, /"KON-1","2","0"|"KON-1",2,0|"KON-1","2",/); assert(!/or_|ho_/.test(text), text)
  // The supplier reads ringgit, not sen.
  const owed = (await view(money, 'consign.items?supplier=' + supplier.id)).amount; assert(text.includes(`"${market === 'MY' ? owed / 100 : owed}"`), text)
  // The same on paper, before and after the money goes out.
  await d.getByRole('link', { name: 'Print for the supplier' }).click(); const goods = money.getByRole('table', { name: 'Goods sold' }); await goods.waitFor(); await money.getByText('Not paid yet').waitFor(); assert.ok((await goods.innerText()).includes('KON-1')); await money.getByRole('table', { name: 'Your goods that are still with us' }).waitFor()
  const said = await money.locator('main').innerText(); assert.doesNotMatch(said, /\b(cz|pt|f)\.[a-z]+/); assert.deepEqual(await sound(money, 'the settlement for the supplier'), []); await shot(money, market + '-settlement')
  for (const l of [1, 0]) { await setLang(money, l); await money.getByRole('table').first().waitFor(); assert.deepEqual(await sound(money, 'the settlement in language ' + l), []) } await setLang(money, 2)
  await money.emulateMedia({ media: 'print' }); await money.setViewportSize({ width: 718, height: 1047 }); assert.ok(await money.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'the paper fits A4'); assert.equal(await money.locator('main button:visible, main a:visible, nav:visible').count(), 0); await shot(money, market + '-settlement-paper')
  await w.goto(x.base + '/staff/lots/' + lot.id); await setLang(w, 2); await w.getByText('Send back by').waitFor()
})
