// A booked visit whose host got the day off: the page asks for someone else, and the shop no longer offers the host's free times.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.equal(a.error, undefined, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, tz, zone] of [['ID', undefined, 'Asia/Jakarta', '+07:00'], ['MY', small, 'Asia/Kuala_Lumpur', '+08:00']] as const) test(`[R101] ${market}: a visit whose host has the day off gets someone else`, async () => {
  const p = await x.staff('manager', market, '/staff', size), a = await x.staff('adviser', market, '/staff'), me = await view(p, 'me'), adviser = (await view(a, 'me')).staff as string, at = me.grants[0].location as string, day = new Date(Date.now() + 9 * 86400000).toLocaleDateString('en-CA', { timeZone: tz }), starts = (h: string) => Date.parse(`${day}T${h}:00${zone}`)
  const open = (h: string) => act(p, 'slot.save', { location: at, service: 'consultation', starts: starts(h), langs: '0,2', operator: adviser, capacity: 2 }), booked = (await open('03:00')).id as string, empty = (await open('04:00')).id as string; await act(p, 'booking.make', { slot: booked, name: 'Example Guest' })
  const shop = async () => ((await p.evaluate(async (m: string) => (await fetch('/api/v1/shop/slots?market=' + m)).json(), market)).items as Row[]).map(s => s.id); assert((await shop()).includes(empty))
  const ask = await act(a, 'dayoff.ask', { first: day, last: day }); await act(p, 'dayoff.answer', { id: ask.id, grant: true }); assert(!(await shop()).includes(empty)); assert(!(await shop()).includes(booked))
  for (const [lang, away, other] of [[0, 'Tidak bekerja saat itu', 'Pilih petugas lain'], [1, 'Tidak bekerja ketika itu', 'Pilih petugas lain'], [2, 'Not working then', 'Choose someone else']] as const) {
    await setLang(p, lang); await p.goto(x.base + '/staff/visits'); await p.locator('main input[type=date]').first().fill(day); const box = p.locator('main section', { hasText: 'Example Guest' }).last(); await box.getByText(away).waitFor(); await box.getByRole('button', { name: other }).waitFor(); assert.deepEqual(await sound(p, 'visits ' + lang), [])
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-visits-${lang}.png`, fullPage: true })
  }
  const box = p.locator('main section', { hasText: 'Example Guest' }).last(); await box.getByRole('button', { name: 'Choose someone else' }).click(); await dialog(p).locator('select').first().selectOption(adviser); await dialog(p).locator('button[type=submit]').click(); await dialog(p).getByText('does not work on that day').waitFor()
  await dialog(p).locator('select').first().selectOption(me.staff); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); await box.getByText('Not working then').waitFor({ state: 'detached' }); assert((await shop()).includes(booked))
})
