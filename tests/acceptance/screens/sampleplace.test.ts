// The history of samples: whoever looks after two stores reads which one gave them, a store reads only its own.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const act = async (p: any, op: string, input: Row): Promise<Row> => { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png`, fullPage: true }) }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['ID', small, 2]] as const) test(`[R091] ${market} ${lang}: the history of samples names the store where somebody sees more than one`, async () => {
  const m = await x.staff('manager', market, '/staff', size); await setLang(m, lang); const at = (await view(m, 'me')).grants[0].location, seen = await view(m, 'discovery'), vial = (seen.vials as Row[]).filter(k => k.kind === 'vial')[lang]!, name = (seen.places as Row[]).find(p => p.id === at)!.name
  await act(m, 'sample.give', { location: at, sku: vial.id, ref: 'v-' + lang, subject: 'v-' + lang, campaign: 'Opening ' + lang })
  const read = async (who: string) => { const p = who === 'manager' ? m : await x.staff(who, market, '/staff', size); await setLang(p, lang); await p.goto(x.base + '/staff/discovery?part=given'); await p.getByText('Opening ' + lang).first().waitFor(); assert.deepEqual(await sound(p, 'samples, ' + who), []); await shot(p, `${market}${lang}-samples-${who}`); return p.locator('main table').innerText() as Promise<string> }
  assert.ok(!(await read('manager')).includes(name), 'one store, so no name beside each line')
  if (((await view(await x.staff('owner', market, '/staff'), 'discovery')).places as Row[] | undefined ?? []).length > 1) assert.ok((await read('owner')).includes(name), 'the store beside the line')
  else assert.equal(market, 'MY', 'only Malaysia has one store')
})
