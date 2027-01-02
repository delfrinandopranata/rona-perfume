// A sales hold past its review day: the start page names it, and the hold is kept with a new day in one step.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size, tz] of [['ID', undefined, 'Asia/Jakarta'], ['MY', small, 'Asia/Kuala_Lumpur']] as const) test(`${market}: a hold past its review day is kept with a new one`, async () => {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', { timeZone: tz }), p = await x.staff('safety', market, '/staff', size), { skus } = await view(p, 'launch') as { skus: Row[] }, shot = async (name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  await act(p, 'switch.set', { scope: 'sku', target: skus[0].id, state: 'held', reason: 'Label check', review_day: day(-2) }); await act(p, 'switch.set', { scope: 'capability', target: 'messaging', state: 'held', reason: 'Wrong text', review_day: day(0) })
  await act(p, 'switch.set', { scope: 'sku', target: skus[1].id, state: 'held', reason: 'Waiting for a photo', review_day: day(5) })
  for (const [lang, job, today, soon, keep] of [[0, 'Penjualan yang ditahan perlu ditinjau lagi', 'hari ini', 'Tinjau penahanan', 'Tetap tahan'], [1, 'Jualan yang ditahan perlu disemak semula', 'hari ini', 'Semak penahanan', 'Terus tahan'], [2, 'Sales holds to review', 'today', 'Review the hold', 'Keep on hold']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff'); await p.locator('main').getByText(job).first().waitFor(); assert.deepEqual(await sound(p, 'start ' + lang), []); await shot('start-' + lang)
    await p.goto(x.base + '/staff/ahead'); await p.locator('main').getByText(soon).first().waitFor(); assert.equal(await p.locator('main').getByText(soon).count(), 2); assert.deepEqual(await sound(p, 'ahead ' + lang), []); await shot('ahead-' + lang)
    await p.goto(x.base + '/staff/launch'); await p.getByRole('button', { name: keep }).first().waitFor(); assert.equal(await p.getByRole('button', { name: keep }).count(), 3); assert.equal(await p.locator('main').getByText(today, { exact: true }).count(), 1); assert.deepEqual(await sound(p, 'holds ' + lang), []); await shot('holds-' + lang)
  }
  const was = (await view(p, 'launch')).holds.find((h: Row) => h.target === skus[0].id)
  await p.getByRole('button', { name: 'Keep on hold' }).first().click(); const box = p.getByRole('dialog'); await box.locator('input[type=date]').fill(day(14)); assert.deepEqual(await sound(p, 'keep'), []); await shot('keep'); await box.getByRole('button', { name: 'Keep on hold' }).click(); await box.waitFor({ state: 'hidden' })
  const is = (await view(p, 'launch')).holds.find((h: Row) => h.target === skus[0].id); assert.equal(new Date(is.review_at).toISOString().slice(0, 10), day(14)); assert.equal(is.starts, was.starts, 'it has been on hold since the first day'); assert.equal(is.reason, 'Label check'); assert(is.seq > was.seq)
  const left = (await view(p, 'work')).work.find((w: Row) => w.id === 'holdreview'); assert.deepEqual([left.n, left.late], [1, 0])
  // A new hold for every channel, and the request to open one: both start from this page.
  await p.locator('main').getByRole('button', { name: 'Hold sales' }).click(); await box.getByLabel('Applies to').selectOption(skus[2].id); await box.getByLabel('Reason').fill('Broken caps'); await Promise.all([p.waitForResponse(r => r.url().endsWith('/do/switch.set')), box.getByRole('button', { name: 'Hold sales' }).click()]); await box.getByRole('button', { name: 'Close' }).last().click()
  assert.equal((await view(p, 'launch')).holds.find((h: Row) => h.target === skus[2].id).channel, '*')
  await p.locator('main table').first().getByRole('button', { name: 'Open' }).first().click(); await box.getByLabel('Reason').fill('Text is right'); await box.getByRole('button', { name: 'Open' }).click(); await box.getByRole('button', { name: 'Close' }).last().waitFor(); await box.getByLabel('Reason').waitFor({ state: 'hidden' }); await shot('asked'); assert((await view(p, 'approvals')).items.some((a: Row) => a.op === 'switch.set' && a.state === 'pending'), 'somebody else decides')
})
