// Old records on the limits page: the dry run and who sees it.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site(5353) }); after(() => x?.close())
const names = [/Catatan lama/, /Rekod lama/, /Old records/], tries = ['Uji coba', 'Percubaan', 'Dry run']

test('[R014.1] an owner tries the move on a small phone in every language and nothing changes', async () => {
  for (const lang of [0, 1, 2]) {
    const p = await x.staff('owner', 'ID', '/staff/capacity', small); await setLang(p, lang); await p.reload(); await p.getByRole('heading', { name: names[lang] }).waitFor()
    const wrote: string[] = []; p.on('request', r => { if (r.method() !== 'GET') wrote.push(r.url()) }); await p.getByRole('button', { name: tries[lang] }).click(); await p.getByRole('table', { name: tries[lang] }).waitFor()
    assert.deepEqual(await sound(p, 'old records ' + lang), []); assert.deepEqual(wrote, [])
    if (lang === 2) { await p.getByText('The second database has not been created yet.').waitFor(); assert.equal(await p.getByRole('button', { name: 'Turn on' }).count(), 0, 'nothing to turn on without a second database'); await p.getByRole('spinbutton').fill('2'); assert(await p.getByRole('button', { name: 'Dry run' }).isDisabled()) }
  }
})
test('[R003.1] a manager sees the limits but not the old records', async () => {
  const p = await x.staff('manager', 'ID', '/staff/capacity'); await setLang(p, 2); await p.reload(); await p.getByRole('heading', { name: 'Stop-sale steps' }).waitFor(); assert.equal(await p.getByRole('heading', { name: 'Old records' }).count(), 0)
})
