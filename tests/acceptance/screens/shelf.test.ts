// Testers of a stopped lot, a count that can only be turned down, and a set that is taken apart, on a laptop and a phone.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const store = async (p: any) => ((await view(p, 'discovery')).kits as Row[]).find(k => k.possible.some((s: Row) => s.units > 3))!
  test(`[R037.3] ${market}: sets are taken apart on the page of their lot`, async () => {
    const p = await start('warehouse'), kit = await store(p), at = kit.possible.find((s: Row) => s.units > 3), made = await act(p, 'kit.assemble', { kit: kit.id, location: at.location, units: 3, code: 'SET-APART' })
    await p.goto(x.base + '/staff/lots/' + made.id); await p.getByRole('button', { name: 'Take sets apart' }).click(); assert.deepEqual(await sound(p, 'taking sets apart'), [])
    await dialog(p).getByLabel(/^Units/).fill('2'); await dialog(p).getByLabel(/^Reason/).fill('Season is over'); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' })
    const left = (await view(p, 'lot?id=' + made.id)).stock as Row[]; assert.equal(left.find(s => s.bucket === 'quarantine')!.qty, 1); assert.equal(await p.getByRole('button', { name: 'Record a count' }).count(), 0)
  })
  test(`[R039.2] ${market}: a tester of a held lot stands first and says to take it off the shelf`, async () => {
    const m = await start('manager'), s = await start('safety'), at = (await store(m)).possible[0].location, lots = ((await view(m, 'lots?state=released&n=1000&at=' + at)).items as Row[]).filter(l => ['bottle', 'partner'].includes(l.sku_kind) && l.state === 'released')
    let open: Row[] = []; for (const l of lots) { try { await act(m, 'tester.open', { location: at, lot: l.id, check_days: 30 + open.length }); open.push(l) } catch { /* none left here */ } if (open.length === 2) break } assert.equal(open.length, 2)
    await act(s, 'lot.hold', { id: open[1].id, reason: 'Odd smell' }); await m.goto(x.base + '/staff/discovery?part=testers'); const list = m.getByRole('table', { name: 'Testers' }); await list.waitFor()
    assert.match(await list.locator('tbody tr').first().innerText(), new RegExp(`${open[1].code}[\\s\\S]*Lot on hold\\. Take it off the shelf\\.`)); assert.match(await list.locator('tbody tr').last().innerText(), /Fine to use/); assert.deepEqual(await sound(m, 'testers'), [])
  })
}
