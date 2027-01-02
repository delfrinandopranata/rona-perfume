// An order of supplies that should be in by now says so, and the manager can keep waiting or order again. The server's answer is moved back sixteen days here; the days themselves are tested in platform/tests/supplies-late.test.ts.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const words = [['Masih ditunggu', 'Dipesan 16 hari lalu', 'Tampilkan daftar', 'Tandai sudah dipesan'], ['Masih ditunggu', 'Dipesan 16 hari lalu', 'Tunjukkan senarai', 'Tanda sudah dipesan'], ['Still expected', 'Ordered 16 days ago', 'Show the list', 'Mark as ordered']] as const
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: a late order of supplies is marked and can be waited for once more`, async () => {
  const p = await x.staff('owner', market, '/staff', size), at = (await view(p, 'supplies')).at, thing = `Gift ribbon ${lang}`, [again, late, show, order] = words[lang], old = (r: Row) => r.ordered_at ? { ...r, ordered_at: r.ordered_at - 16 * 86400000, waited: 16 } : r; await setLang(p, lang)
  const { id } = await act(p, 'supplies.add', { location: at, thing }); await act(p, 'supplies.level', { id, level: 'low' }); await act(p, 'supplies.order', { id })
  await p.route(/\/api\/v1\/staff\/(supplies|needs)(\?|$)/, async route => { const r = await route.fetch(), got = await r.json(); got.items = got.items.map((g: Row) => g.stores ? { ...g, stores: g.stores.map(old) } : old(g)); await route.fulfill({ response: r, json: got }) })
  await p.goto(x.base + '/staff/checklist?part=supplies'); const go = p.getByRole('button', { name: new RegExp(`^${again}.*${thing}`) }), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); await p.getByText(late).first().waitFor(); assert.deepEqual(await sound(p, 'the list'), []); await shot(p, `lat-${lang}-a`)
  await go.click(); await d.waitFor(); assert.deepEqual(await sound(p, 'the question'), []); await shot(p, `lat-${lang}-b`); const r = p.waitForRequest((r: any) => r.url().includes('/do/supplies.order')); await d.locator('button[type=submit]').click(); assert.deepEqual((await r).postDataJSON(), { id })
  await p.reload(); const list = p.getByRole('button', { name: show }); if (await view(p, 'supplies').then(v => v.many)) { await list.click(); await p.getByRole('button', { name: new RegExp(`^${order}.*${thing}`) }).scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'all stores'), []); await shot(p, `lat-${lang}-c`) }
})
