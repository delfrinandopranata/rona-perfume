// A development brief that is written anew keeps its approved version in view, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R021] ${market}: the approved brief can be read beside the new version`, async () => {
  const p = await x.staff('studio', market, '/staff', size), o = await x.staff('owner', market); await setLang(p, 2)
  const scent = await p.evaluate(async () => { const c = await (await fetch('/api/v1/staff/catalogue')).json(); return c.scents.find((s: any) => c.houses.find((h: any) => h.id === s.house).kind === 'own').id }), data = { audience: 'Commuters ' + market, format: '30 ml', cost_target: 50000, manufacturer: 'Lab', checkpoints: ['First'], evaluation: 'passed' }
  const { id } = await act(p, 'doc.save', { kind: 'brief', subject: scent, data }); await act(p, 'doc.move', { id, rev: 1, to: 'review', reason: 'Ready' }); await act(o, 'doc.move', { id, rev: 1, to: 'approved', reason: 'Good' }); await act(p, 'doc.save', { id, rev: 1, kind: 'brief', subject: scent, data: { ...data, format: '50 ml', evaluation: 'failed' } })
  await p.goto(x.base + '/staff/development?part=brief'); await p.locator('main tbody tr, main li').filter({ hasText: 'Commuters ' + market }).first().getByRole('button').first().click(); const d = p.locator('dialog[open]').last(); await d.getByText('In force: revision 1').waitFor(); const words = await d.innerText(); assert(words.includes('50 ml') && words.includes('30 ml'), words)
  assert.deepEqual(await sound(p, 'the brief'), []); if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${market}-brief.png` })
})
