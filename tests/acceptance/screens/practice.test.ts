// Who has practised for their role: the manager's overview, and the own list of a cashier, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R118] ${market}: a manager sees who still has to practise, and a cashier only their own practice`, async () => {
  const c = await x.staff('cashier', market, '/staff', size); await setLang(c, 2)
  const act = (op: string, input: object) => c.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]).then((a: any) => { assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a })
  const me = await c.evaluate(async () => (await fetch('/api/v1/staff/me')).json()) as any, d = await act('doc.save', { kind: 'training', data: { staff: me.staff, lang: 2, role: 'cashier', tasks: ['pickup'], completed: ['pickup'] } }); await act('doc.move', { id: d.id, rev: 1, to: 'closed', reason: 'Done' })
  await c.goto(x.base + '/staff/practice'); await c.getByRole('heading', { name: 'Your results' }).waitFor(); assert.equal(await c.getByRole('heading', { name: 'Who has practised' }).count(), 0); assert.deepEqual(await sound(c, 'own practice'), []); await shot(c, market + '-own')
  const m = await x.staff('manager', market, '/staff', size); await setLang(m, 2); await m.goto(x.base + '/staff/practice'); await m.getByRole('heading', { name: 'Who has practised' }).waitFor()
  await m.getByText('Not started').first().waitFor(); await m.getByText(/^Still to finish: \d/).waitFor(); await m.locator('main tbody tr, main li').filter({ hasText: me.name }).filter({ hasText: 'Finished' }).first().waitFor()
  assert.deepEqual(await sound(m, 'the overview'), []); await shot(m, market + '-who')
})
