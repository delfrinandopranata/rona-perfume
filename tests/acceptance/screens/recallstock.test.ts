// The page of a recall says where its units are now, and warns before it is closed while some are still held.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang, said] of [['ID', undefined, 0, { held: 'Masih disimpan: ', gone: '2 dimusnahkan', close: 'Penarikan tetap bisa ditutup', ask: 'Unit yang masih disimpan' }], ['MY', small, 2, { held: 'Still held: ', gone: '2 destroyed', close: 'The recall can close anyway', ask: 'Units still held' }]] as const) test(`[R091 R092] ${market}: a recall shows the units still held, and says so before it is closed`, async () => {
  const s = await x.staff('safety', market, '/staff', size), w = await x.staff('warehouse', market, '/staff'); await setLang(s, lang)
  const lot = ((await view(s, 'lots')).items as Row[]).find(l => l.state === 'released' && l.stock.some((q: Row) => q.bucket === 'available' && q.qty > 5))!, r = await act(s, 'recall.open', { lot: lot.id, reason: 'Loose cap' }), at = (await view(s, 'recall?id=' + r.id)).now, row = at.rows.find((q: Row) => q.bucket === 'recall' && q.qty > 2)
  const ask = await act(w, 'stock.move', { lot: row.lot, location: row.location, from: 'recall', to: 'disposed', qty: 2, reason: 'Destroyed' }); await act(s, 'approval.decide', { id: ask.pending, accept: true, reason: 'Seen' })
  await s.goto(x.base + '/staff/recalls/' + r.id); await s.getByText(said.held + (at.held - 2), { exact: true }).waitFor(); await s.getByText(said.gone, { exact: false }).waitFor(); assert.equal(await s.getByText(said.close, { exact: false }).count(), 0, 'nothing to close yet'); assert.deepEqual(await sound(s, 'a running recall'), [])
  for (const i of (await view(s, 'recall?id=' + r.id)).items as Row[]) await act(s, 'recall.resolve', { recall: r.id, kind: i.kind, target: i.target, decision: 'Destroy', state: 'resolved' })
  await s.reload(); await s.getByText(said.close, { exact: false }).waitFor(); assert.deepEqual(await sound(s, 'a recall that can close'), []); await shot(s, market + '-recallnow')
  await s.goto(x.base + '/staff/recalls'); await s.getByRole('link', { name: lot.code }).first().waitFor(); assert.deepEqual(await sound(s, 'the list of recalls'), []); await shot(s, market + '-recalls')
  await act(s, 'recall.close', { id: r.id, preventive: 'New caps' }); const o = await x.staff('owner', market, '/staff', size); await setLang(o, lang); await o.goto(x.base + '/staff/approvals'); const n = (await view(o, 'approvals')).items.find((a: Row) => a.op === 'recall.close').summary.still_held; assert.equal(n, at.held - 2)
  await o.locator('main tr').filter({ hasText: lot.code }).getByRole('button').first().click(); const d = o.getByRole('dialog'); await d.getByText(said.ask, { exact: true }).waitFor(); assert.ok((await d.innerText()).includes(String(n))); assert.deepEqual(await sound(o, 'the request to close a recall'), []); await shot(o, market + '-closeask')
})
