// What a creator brought in, with its file, and a takedown that the renewed agreement no longer needs, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const day = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10)
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R114] ${market}: the orders of a creator are counted by their code, and a renewed agreement ends its takedown`, async () => {
  const ads = await x.staff('marketing', market, '/staff', size), boss = await x.staff('owner', market, '/staff'), money = await x.staff('finance', market, '/staff'), till = await x.staff('cashier', market, '/staff'); await setLang(ads, 2)
  const agreed = async (who: any, kind: string, data: Row) => { const d = await act(ads, 'doc.save', { kind, subject: '', data }); await act(ads, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(who, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Read' }); return d.id as string }
  const deal = { creator: 'Dewi Larasati', rights: 'Reels', gifted: [], disclosure: 'Ad', affiliate: 'DEWI10', share_bp: 750, starts: day(-40), expires: day(30), channels: ['web'] }, id = await agreed(boss, 'creator', deal)
  await ads.goto(x.base + '/staff/publishing?part=creator&id=' + id); const file = ads.locator('dialog[open]').first(), brought = () => ads.locator('dialog[open]').last(); await file.getByText('Rights granted').waitFor(); await file.getByRole('button', { name: 'Orders brought in' }).click(); await brought().getByText('No promotion has the code DEWI10 yet').waitFor()
  await agreed(money, 'promotion', { type: 'percent', value: 1000, min_basket: 0, priority: 1, stackable: false, skus: [], exclude: [], channels: ['*'], funded_by: 'seller', starts: day(-2), expires: day(30), code: 'DEWI10' })
  const sku = ((await view(till, 'catalogue')).items as Row[]).find(k => k.code === 'S01')!, lines = [{ sku: sku.id, qty: 1 }], shift = (await act(till, 'shift.open', { till: (await view(till, 'till')).tills[0].id, float: 1000000 })).id, price = (await view(till, 'price?promo=DEWI10&lines=' + encodeURIComponent(JSON.stringify(lines)))).total; await act(till, 'pos.sale', { shift, lines, promo: 'DEWI10', expect: price, tenders: [{ kind: 'cash', amount: price }] })
  await ads.reload(); await file.getByRole('button', { name: 'Orders brought in' }).click(); await brought().getByRole('button', { name: 'Download the orders (CSV)' }).waitFor(); assert.equal(await brought().getByText('No promotion has the code').count(), 0); assert.deepEqual(await sound(ads, 'the orders of a creator'), []); await shot(ads, market + '-brought')
  const got = await view(ads, 'creator.sales?id=' + id), [csv] = await Promise.all([ads.waitForEvent('download'), brought().getByRole('button', { name: 'Download the orders (CSV)' }).click()]), text = String(readFileSync(await csv.path())); assert.equal(got.orders, 1); assert.equal(got.earned, Math.floor(got.sales * 0.075)); await brought().getByText('Earned by the creator').waitFor(); assert(text.includes(`"${market === 'MY' ? got.sales / 100 : got.sales}"`), text)
  assert((await brought().getByRole('combobox').locator('option').count()) >= 2, 'earlier months can be chosen')
  // While a change is written, the approved agreement stays in force and nothing has to come down.
  const step = (who: any, to: string) => act(who, 'doc.move', { id, rev: 2, to, reason: 'Read' }), downs = async () => ((await view(ads, 'docs?kind=takedown')).items as Row[]).filter(r => r.subject === id).length
  await act(ads, 'doc.save', { id, kind: 'creator', subject: '', rev: 1, data: { ...deal, rights: 'Reels and stories', expires: day(90) } }); await ads.reload(); await file.getByRole('heading', { name: 'In force: revision 1' }).waitFor(); assert.equal(await downs(), 0); assert.deepEqual(await sound(ads, 'an agreement being changed'), []); await file.getByRole('heading', { name: 'In force: revision 1' }).scrollIntoViewIfNeeded(); await shot(ads, market + '-live')
  // Stopping it asks for a takedown. Once it is approved again the request can close as it is.
  await step(ads, 'review'); await step(boss, 'approved'); await ads.reload(); await file.getByText('Reels and stories').waitFor(); assert.equal(await file.getByText('In force: revision').count(), 0); await step(ads, 'suspended'); await step(ads, 'review'); await step(boss, 'approved'); assert.equal(await downs(), 1)
  const down = ((await view(ads, 'docs?kind=takedown')).items as Row[]).find(r => r.subject === id)!; await ads.goto(x.base + '/staff/publishing?part=takedown&id=' + down.id); await file.getByText('Its rights are approved again until').waitFor(); assert.deepEqual(await sound(ads, 'a takedown that is no longer needed'), []); await shot(ads, market + '-again')
  await file.getByLabel('Reason').fill('Renewed'); await file.getByRole('button', { name: 'Mark as closed' }).click(); await file.getByText('closed', { exact: true }).first().waitFor()
})
