// The bags were marked as ordered, but nobody had ordered them. The manager takes it back.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = ['Tandai belum dipesan', 'Tanda belum dipesan', 'Mark as not ordered'] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`${market} ${lang}: an order of supplies is taken back`, async () => {
  const p = await x.staff('manager', market, '/staff', size), at = (await view(p, 'me')).grants[0].location, thing = `Small paper bags ${lang}`; await setLang(p, lang)
  const { id } = await act(p, 'supplies.add', { location: at, thing }); await act(p, 'supplies.level', { id, level: 'out' }); await act(p, 'supplies.order', { id }); await p.goto(x.base + '/staff/checklist?part=supplies')
  const go = p.getByRole('button', { name: new RegExp(`^${words[lang]}.*${thing}`) }), d = p.locator('dialog[open]').last(); await go.scrollIntoViewIfNeeded(); assert.deepEqual(await sound(p, 'the list'), []); await shot(p, `uno-${lang}-a`); await go.click(); await d.waitFor(); assert.deepEqual(await sound(p, 'the question'), []); await shot(p, `uno-${lang}-b`)
  const r = p.waitForResponse((r: any) => r.url().includes('/do/supplies.unorder')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' }); await go.waitFor({ state: 'detached' }); assert.equal((await view(p, 'supplies?at=' + at)).items.find((i: Row) => i.id === id).ordered_at, null)
})
