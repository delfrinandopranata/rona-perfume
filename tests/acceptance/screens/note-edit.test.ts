// A manager corrects a team note, and the cashier who had read it is asked again.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Ubah', 'Sudah saya baca', 'Catatan ini baru saja diubah.'], ['Ubah', 'Sudah saya baca', 'Nota ini baru sahaja diubah.'], ['Change', 'I have read this', 'This note has just been changed.']] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a team note is corrected`, async () => {
  const w = words[lang], p = await x.staff('manager', market, '/staff', size), c = await x.staff('cashier', market, '/staff', size), old = `Stock count on Fryday at eight, please bring the blue list ${lang}`, text = old.replace('Fryday', 'Friday'); await setLang(p, lang); await setLang(c, lang)
  const made = await p.evaluate(async (note: string) => { const at = (await (await fetch('/api/v1/staff/notes')).json()).places[0].id; return (await fetch('/api/v1/staff/do/note.post', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ location: at, note, confirm: true, expires: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10) }) })).status }, old); assert.equal(made, 200)
  const row = (q: typeof p, s: string) => q.locator('main li').filter({ hasText: s }), box = (q: typeof p) => q.locator('dialog[open]').last(), send = async (q: typeof p, op: string) => { const r = q.waitForResponse((r: any) => r.url().includes('/do/' + op)); await box(q).locator('button[type=submit]').click(); return (await r).status() }, read = (q: typeof p, s: string) => row(q, s).getByRole('button', { name: w[1] })
  await p.reload(); await c.reload(); await read(c, old).click(); await box(c).waitFor()
  await row(p, old).waitFor(); assert.deepEqual(await sound(p, 'the notes'), []); await row(p, old).getByRole('button', { name: w[0] }).first().click(); const field = box(p).locator('textarea,input[type=text]').first(); assert.equal(await field.inputValue(), old); await field.fill(text); assert.deepEqual(await sound(p, 'the form'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}note-${lang}-a.png` })
  assert.equal(await send(p, 'note.edit'), 200); await box(p).waitFor({ state: 'detached' }); await row(p, text).waitFor(); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}note-${lang}-b.png` })
  // The cashier's open form still shows the old words.
  assert.equal(await send(c, 'note.seen'), 409); await box(c).getByText(w[2]).waitFor(); if (process.env.SHOTS) await c.screenshot({ path: `${process.env.SHOTS}note-${lang}-c.png` })
  await c.reload(); await read(c, text).click(); assert.equal(await send(c, 'note.seen'), 200); await box(c).waitFor({ state: 'detached' })
})
