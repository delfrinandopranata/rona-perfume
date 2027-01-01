// The form for samples, on a laptop and a phone: it counts what the store has left and offers no vial that it can't give.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row) => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.equal(a.error, undefined, op + ' ' + JSON.stringify(a.error)) }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R091] ${market}: a vial that the store can't give is not offered`, async () => {
  const a = await x.staff('adviser', market, '/staff', size), s = await x.staff('safety', market, '/staff'), rows = (await view(a, 'discovery')).vials.filter((v: Row) => v.kind === 'vial') as Row[], row = (v: Row) => a.locator('main li', { hasText: v.code }), at = (await view(a, 'me')).grants[0].location as string, [first, gone] = rows as [Row, Row]
  for (const l of (await view(s, 'lots')).items as Row[]) if (l.state === 'released' && JSON.stringify(l).includes(gone.code)) await act(s, 'recall.open', { lot: l.id, reason: 'Wrong oil' })
  for (const [lang, out, left] of [[0, 'Habis di toko ini', 'Sisa '], [1, 'Habis di kedai ini', 'Baki '], [2, 'None in this store', ' left']] as const) {
    await setLang(a, lang); await a.goto(x.base + '/staff/discovery'); await row(gone).getByText(out).waitFor(); assert.equal(await row(gone).locator('input').isDisabled(), true); assert.match(await row(first).innerText(), new RegExp(left.trim())); assert.deepEqual(await sound(a, 'the form ' + lang), [])
    if (process.env.SHOTS) await a.screenshot({ path: `${process.env.SHOTS}${market}-left-${lang}.png`, fullPage: true })
  }
  const n = first.left[at] as number; await row(first).getByText(`${n} left`, { exact: true }).waitFor(); await row(first).locator('input').check(); await a.locator('main form button[type=submit]').click(); await row(first).getByText('Given so far').waitFor()
  await a.getByRole('button', { name: 'Next visitor' }).click(); await row(first).getByText(`${n - 1} left`, { exact: true }).waitFor()
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R037] ${market}: the page of the sets says how many can be made and what runs out first`, async () => {
  const m = await x.staff('manager', market, '/staff', size), at = (await view(m, 'me')).grants[0].location as string, kit = (await view(m, 'discovery')).kits[0] as Row, part = ((await view(m, 'discovery')).vials as Row[]).find(v => v.code === 'V03')!
  await act(m, 'sample.give', { location: at, sku: part.id, ref: 'v-first', subject: 'v-first' }); await act(m, 'sample.give', { location: at, sku: part.id, ref: 'v-second', subject: 'v-second' })
  const now = ((await view(m, 'discovery')).kits as Row[]).find(k => k.id === kit.id)!.possible.find((p: Row) => p.location === at) as Row
  for (const [lang, word] of [[0, 'Habis lebih dulu: '], [1, 'Habis dahulu: '], [2, 'Runs out first: ']] as const) {
    await setLang(m, lang); await m.goto(x.base + '/staff/discovery?part=sets'); const row = m.locator('main li', { hasText: now.name }).first(); await row.getByText(word + now.first[0]).waitFor(); assert.match(await row.innerText(), new RegExp(`: ${now.units}\\b`)); assert.deepEqual(await sound(m, 'the sets ' + lang), [])
    if (process.env.SHOTS) await m.screenshot({ path: `${process.env.SHOTS}${market}-sets-${lang}.png`, fullPage: true })
  }
})
