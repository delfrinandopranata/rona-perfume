// An approved gift season as customers read it: the last order day, the promised day and the note, and nothing that is meant for staff. All goods and dates are made up.
import test, { after, before, describe } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { browserPath, site } from './site.ts'
import type { Site } from './site.ts'
import { copy } from '../web/src/shop/copy.ts'
import { DAY } from '../server/core.ts'
import { seasonsFor } from '../web/src/shop/lib/catalogue.ts'

const skip = browserPath ? false : 'No Chromium on this machine', shots = process.env.SHOTS, axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')
const said = (id: string, ms: string, en: string) => ({ promise_note_id: id, promise_note_ms: ms, promise_note_en: en }), late = said('Digeser setelah persetujuan terlambat', 'Dianjak selepas kelulusan lewat', 'Moved after a late approval')
const locale = ['id-ID', 'ms-MY', 'en-GB']
test('R107 a season is open on its last order day, closed on the next, and gone after the promised day', () => {
  const all = [{ event: 'A', sku: 'a', cutoff: '2027-03-01', promise: '2027-03-05', notes: ['', '', ''] }, { event: 'All', sku: null, cutoff: '2027-03-02', promise: '2027-03-06', notes: ['', '', ''] }], open = (day: string, skus?: string[]) => seasonsFor(all, day, skus).map(x => [x.event, x.open])
  assert.deepEqual(open('2027-03-01'), [['A', true], ['All', true]]); assert.deepEqual(open('2027-03-02'), [['A', false], ['All', true]]); assert.deepEqual(open('2027-03-06'), [['All', false]]); assert.deepEqual(open('2027-03-07'), [])
  assert.deepEqual(open('2027-03-01', ['b']), [['All', true]]); assert.deepEqual(seasonsFor(undefined, '2027-03-01'), [])
})
for (const [m, code, l] of [['ID', 'id/id', 0], ['MY', 'my/ms', 1], ['MY', 'my/en', 2]] as const) describe(`a gift season in the shop: ${code}`, { skip }, () => {
  let x: Site; before(async () => { x = await site(); if (shots) mkdirSync(shots, { recursive: true }) }); after(() => x?.close())
  const s = (k: keyof typeof copy, v: Record<string, string> = {}) => copy[k][l]!.replace(/\{(\w+)\}/g, (_, n) => v[n] ?? ''), iso = (n: number) => new Date(Date.now() + n * DAY + (m === 'ID' ? 7 : 8) * 3600000).toISOString().slice(0, 10), day = (d: string) => new Intl.DateTimeFormat(locale[l], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(d))
  const season = (more: object) => x.rig.approve(m, 'marketing', 'owner', 'season', '', { event: 'Hari Raya', event_day: iso(60), cutoff: iso(40), promise: iso(50), ...said('Dikemas tangan', 'Dibungkus tangan', 'Packed by hand'), pack_capacity: 217, imagery: x.rig.w[m].doc.media, fallback: 'Only staff read this', ...more })
  const read = async () => (await (await fetch(`${x.base}/api/v1/shop/catalogue?market=${m}`)).json()) as any

  test('R107 the days are shown where goods are chosen and ordered, a late approval shows its moved promise, and staff details stay inside', async () => {
    x.rig.now = Date.now(); const item = (slug: string, kind: string) => x.rig.db.one('SELECT k.id FROM sku k JOIN scent c ON c.id=k.scent WHERE k.entity=? AND c.slug=? AND k.kind=?', x.rig.w[m].entity, slug, kind), bottle = (await item('sela', 'bottle'))!.id
    assert.deepEqual((await read()).seasons, [])
    await season({ sku: bottle }); await season({ event: 'Late one', cutoff: iso(-2), promise: iso(20), ...late }); const old = await season({ event: 'Old plan' }); await x.rig.db.batch([x.rig.db.q("UPDATE doc SET data=json_set(data,'$.event','Heals stress') WHERE id=?", old)]); const one = await season({ event: 'One note', cutoff: iso(41), promise: iso(51) }); await x.rig.db.batch([x.rig.db.q("UPDATE doc SET data=json_set(json_remove(data,'$.promise_note_id','$.promise_note_ms','$.promise_note_en'),'$.promise_note','Written before') WHERE id=?", one)]); const draft = await x.rig.do(m, 'marketing', 'doc.save', { kind: 'season', data: { event: 'Only a draft', event_day: iso(60), cutoff: iso(40), promise: iso(50), ...said('x', 'x', 'x'), pack_capacity: 1, imagery: x.rig.w[m].doc.media, fallback: 'x' } }); assert(draft.id)
    await x.rig.db.batch([x.rig.db.q('DELETE FROM shop_page')]); const got = await read(); assert.deepEqual(got.seasons, [{ event: 'Late one', sku: null, cutoff: iso(-2), promise: iso(20), notes: Object.values(late) }, { event: 'Hari Raya', sku: bottle, cutoff: iso(40), promise: iso(50), notes: ['Dikemas tangan', 'Dibungkus tangan', 'Packed by hand'] }, { event: 'One note', sku: null, cutoff: iso(41), promise: iso(51), notes: ['Written before', 'Written before', 'Written before'] }]); assert(!/pack_capacity|:217[,}\]]|Only staff|Only a draft|Heals/.test(JSON.stringify(got)))
    const c = await x.browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(10000)
    const sound = async (name: string) => { await p.evaluate(axe); assert.deepEqual(await p.evaluate("axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }).then(r => r.violations.map(v => v.id + ': ' + v.nodes[0].html))"), [], name); assert(await p.evaluate('document.documentElement.scrollWidth <= innerWidth'), name); if (shots) await p.screenshot({ path: `${shots}/${code.replace('/', '-')}-${name}.png`, fullPage: true }) }
    const list = p.locator('[data-seasons]'), order = s('se_order', { x: day(iso(40)) }), get = s('se_get', { x: day(iso(50)) })
    await p.goto(`${x.base}/${code}`); await p.getByRole('heading', { name: s('se_t') }).waitFor(); const home = await list.innerText(); for (const t of [order, get, ['Dikemas tangan', 'Dibungkus tangan', 'Packed by hand'][l]!, s('se_shut', { x: day(iso(-2)) }), s('se_get', { x: day(iso(20)) }), Object.values(late)[l]!, 'Sela']) assert(home.includes(t), t); await sound('season-home')
    await p.goto(`${x.base}/${code}/scent/sela`); const store = p.getByLabel(s('store')).first(); await p.locator('main h1').first().waitFor(); if (await store.count()) await store.selectOption(x.rig.w[m].store)
    await p.getByRole('radio', { name: s('kind_vial', { n: '2' }) }).check(); assert(!(await list.innerText()).includes('Hari Raya'), 'the sample is not part of it'); await p.getByRole('radio', { name: s('kind_bottle', { n: '30' }) }).check(); await list.getByText('Hari Raya').waitFor(); await sound('season-scent')
    await p.locator('form').getByRole('button', { name: new RegExp('^' + s('add')) }).click(); await p.goto(`${x.base}/${code}/checkout`); await list.waitFor(); const last = await list.innerText(); assert(last.includes(order) && last.includes(get)); assert(!last.includes('Late one'), 'a season that is closed promises nothing to a new order'); await sound('season-checkout'); await c.close()
  })
})
