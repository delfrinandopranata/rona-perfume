// From a customer's reaction to the safety team, and the list of content to take down, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), iso = (n: number) => new Date(Date.now() + n * 86400000 + 8 * 3600000).toISOString().slice(0, 10)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) {
  test(`[R090] ${market}: care hands a reaction to safety, and safety reads it without the customer`, async () => {
    const p = await x.staff('care', market, '/staff', size); await setLang(p, 2); const store = (await view(p, 'organisation')).locations.find((l: Row) => l.kind === 'store')
    const { id } = await act(p, 'doc.save', { kind: 'care', data: { topic: 'Customer: reaction', location: store.id, note: 'Ana says her skin is red', due: iso(1) } })
    await p.goto(x.base + '/staff/care?id=' + id); const d = p.locator('dialog[open]').last(); await d.getByRole('button', { name: 'Report to safety' }).click(); await p.getByLabel(/^Health complaint/).fill('Red skin on an elbow'); assert.deepEqual(await sound(p, 'the report'), []); await shot(p, market + '-report')
    await p.locator('dialog[open]').last().locator('button[type=submit]').click(); await d.getByText('with safety').waitFor(); assert.equal(await d.getByRole('button', { name: 'Report to safety' }).count(), 0); assert.deepEqual(await sound(p, 'the request'), []); await shot(p, market + '-request')
    const s = await x.staff('safety', market, '/staff', size); await setLang(s, 2); await s.goto(x.base + '/staff/recalls?part=adverse'); const row = s.locator('main tbody tr, main li').filter({ hasText: 'Red skin on an elbow' }).first(); await row.getByRole('button').first().click(); const r = s.locator('dialog[open]').last(); await r.getByText('Red skin on an elbow').first().waitFor()
    const words = await r.innerText(); assert(!/Ana|dc_/.test(words), words); assert.deepEqual(await sound(s, 'the adverse report'), []); await shot(s, market + '-adverse')
  })
  test(`[R114] ${market}: content to take down has a name, in the language of the reader`, async () => {
    const p = await x.staff('marketing', market, '/staff', size); await setLang(p, 2); const { id } = await act(p, 'doc.save', { kind: 'creator', subject: 'c-' + market, data: { creator: 'Dewi', rights: 'Reels', gifted: [], disclosure: 'Ad', starts: iso(-5), expires: iso(30), channels: ['web'] } }); await act(p, 'doc.move', { id, rev: 1, to: 'review', reason: 'Ready' })
    const o = await x.staff('owner', market, '/staff'); await act(o, 'doc.move', { id, rev: 1, to: 'approved', reason: 'Checked' }); await act(o, 'doc.move', { id, rev: 1, to: 'suspended', reason: 'Asked to stop' })
    for (const [l, words] of [[0, 'Kanal kreator'], [1, 'Saluran pencipta'], [2, 'Creator channels']] as const) { await setLang(p, l); await p.goto(x.base + '/staff/publishing?part=takedown'); const row = p.locator('main tbody tr, main li').filter({ hasText: words }).first(); await row.waitFor(); assert.match(await row.innerText(), /Dewi/) }
    assert.deepEqual(await sound(p, 'the takedowns'), []); await shot(p, market + '-takedowns'); await p.locator('main tbody tr, main li').filter({ hasText: 'Dewi' }).first().getByRole('button').first().click(); const d = p.locator('dialog[open]').last(); await d.getByText('Dewi').first().waitFor(); assert(!(await d.innerText()).includes('dc_')); assert.deepEqual(await sound(p, 'a takedown'), []); await shot(p, market + '-takedown')
  })
  test(`[R090] ${market}: a reported lot that is still on sale is named, and one press leads to where it can be stopped`, async () => {
    const s = await x.staff('safety', market, '/staff', size); await setLang(s, 2); const lot = ((await view(s, 'lots?n=1000')).items as Row[]).find(l => l.state === 'released' && l.stock.some((q: Row) => q.bucket === 'available' && q.qty > 0))!, told = (health: string, code: string) => act(s, 'doc.save', { kind: 'adverse', data: { lot: code, health, reviewer: 'Dr', channel: 'phone', due: iso(1) } })
    await told('Itching hands', lot.code.toLowerCase()); await told('Red neck', lot.code); await told('No box left', 'NOPE-9'); const read = async (health: string) => { const row = s.locator('main tbody tr, main li').filter({ hasText: health }).first(); await row.getByRole('button').first().click(); const r = s.locator('dialog[open]').last(); await r.getByText(health).first().waitFor(); return r }
    await s.goto(x.base + '/staff/records/adverse'); let r = await read('No box left'); await r.getByText('No lot has the code NOPE-9.', { exact: false }).waitFor(); assert.deepEqual(await sound(s, 'a report with an unknown lot'), [])
    await s.goto(x.base + '/staff/recalls?part=adverse'); r = await read('Red neck'); await r.getByText('This lot is still on sale:', { exact: false }).waitFor(); await r.getByText('Other reports about this lot: 1', { exact: true }).waitFor(); assert.deepEqual(await sound(s, 'a report about a lot on sale'), []); await r.getByText('This lot is still on sale:', { exact: false }).scrollIntoViewIfNeeded(); if (process.env.SHOTS) await s.screenshot({ path: `${process.env.SHOTS}${market}-reaction.png` })
    await r.getByRole('link', { name: lot.code, exact: false }).click(); await s.waitForURL('**/staff/lots/' + lot.id)
  })
}
