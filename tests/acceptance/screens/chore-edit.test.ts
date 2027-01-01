// The manager corrects a task on the daily checklist.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const words = [['Ubah tugas', 'Simpan', 'Saat tutup', 'Belum ada yang diubah.'], ['Ubah tugas', 'Simpan', 'Semasa tutup', 'Belum ada yang diubah.'], ['Change task', 'Save', 'Closing', 'Nothing is changed yet.']] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a task on the checklist is changed`, async () => {
  const w = words[lang], p = await x.staff('manager', market, '/staff/checklist', size), d = p.locator('dialog[open]').last(), main = p.locator('main'), task = `Swich on the lamps ${lang}`, better = `Switch on the lamps and the sign ${lang}`; await setLang(p, lang)
  const made = await p.evaluate(async (task: string) => { const at = (await (await fetch('/api/v1/staff/chores')).json()).at; return (await fetch('/api/v1/staff/do/chore.add', { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify({ location: at, part: 'open', task }) })).status }, task); assert.equal(made, 200)
  await p.reload(); const row = main.getByRole('listitem').filter({ hasText: task }), send = async () => { const r = p.waitForResponse((r: any) => r.url().includes('/do/chore.edit')); await d.locator('button[type=submit]').click(); return (await r).status() }
  await row.waitFor(); assert.deepEqual(await sound(p, 'the list'), []); await row.getByRole('button', { name: w[0] }).click(); const field = d.getByRole('textbox'); assert.equal(await field.inputValue(), task)
  assert.equal(await send(), 409); await d.getByText(w[3]).waitFor(); await field.fill(better); assert.deepEqual(await sound(p, 'the form'), []); if (process.env.SHOTS) { await p.screenshot({ path: `${process.env.SHOTS}chore-${lang}-a.png` }) }
  assert.equal(await send(), 200); await d.waitFor({ state: 'detached' }); await main.getByText(better, { exact: true }).waitFor(); assert.equal(await main.getByText(task, { exact: true }).count(), 0); if (process.env.SHOTS) { await main.getByText(better, { exact: true }).scrollIntoViewIfNeeded(); await p.screenshot({ path: `${process.env.SHOTS}chore-${lang}-b.png` }) }
})
