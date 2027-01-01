// Units kept for a sales channel: the forms that send stock and the page of a lot say how many may leave, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row) => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.equal(a.error, undefined, op + ' ' + JSON.stringify(a.error)) }
const says = [['3 bisa keluar dari sini', 'Kirim stok', 'Isi stok toko'], ['3 boleh keluar dari sini', 'Hantar stok', 'Isi stok kedai'], ['3 can leave here', 'Send stock', 'Fill up a store']] as const

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R034] ${market}: the forms that send stock leave out what is kept for a channel`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location as string, lot = ((await view(p, `lots?at=${at}&state=released&n=1000`)).items as Row[]).find(l => l.sku_kind === 'bottle' && (l.stock as Row[]).some(s => s.location === at && s.bucket === 'available' && s.qty > 5))!
  const all = ((await view(p, `lots?at=${at}&state=released&n=1000`)).items as Row[]).filter(l => l.sku === lot.sku).flatMap(l => l.stock as Row[]).filter(s => s.location === at && s.bucket === 'available').reduce((a, s) => a + s.qty, 0)
  await act(p, 'allocation.set', { sku: lot.sku, location: at, slice: 'web', target: all - 3, reason: 'Kept for the shop' })
  for (const [lang, [room, send, fill]] of says.entries()) {
    await setLang(p, lang as 0 | 1 | 2)
    await p.goto(x.base + '/staff/lots/' + lot.id); await p.locator('main').getByText(room).first().waitFor(); assert.deepEqual(await sound(p, 'the lot ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-lot-${lang}.png`, fullPage: true })
    await p.goto(x.base + '/staff/transfers'); await p.getByRole('button', { name: send, exact: true }).click(); await dialog(p).locator(`option[value="${lot.id}"]`).waitFor({ state: 'attached' }); await dialog(p).locator('select', { has: p.locator(`option[value="${lot.id}"]`) }).selectOption(lot.id)
    await dialog(p).getByText(room).first().waitFor(); assert.deepEqual(await sound(p, 'sending ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-send-${lang}.png` })
    await p.goto(x.base + '/staff/transfers'); await p.getByRole('button', { name: fill, exact: true }).first().click(); const goal = dialog(p).locator('select').last(); await goal.waitFor(); if (!await goal.inputValue()) await goal.selectOption({ index: 1 })
    await dialog(p).getByText(room).first().waitFor(); assert.deepEqual(await sound(p, 'filling ' + lang), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-ship-${lang}.png` })
  }
  // One more than may leave is stopped in the form, and as many as may leave go.
  const row = dialog(p).locator('li', { hasText: '3 can leave here' }), units = row.locator('input'); await units.fill('4'); await dialog(p).getByText('More than there is here').waitFor(); await units.fill('3'); await dialog(p).getByText('More than there is here').waitFor({ state: 'detached' })
  for (const other of await dialog(p).locator('li input').all()) if (await other.getAttribute('aria-label') !== await units.getAttribute('aria-label') && await other.inputValue()) await other.fill('')
  await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); assert.equal((await view(p, `lots?at=${at}&state=released&n=1000`)).room[lot.sku], 0)
  await p.goto(x.base + '/staff/lots/' + lot.id); await p.getByText('0 can leave here').waitFor(); assert.equal(await p.getByRole('button', { name: 'Send elsewhere' }).count(), 0)
})
