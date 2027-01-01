// Finance moved a payout difference to the wrong account, sees it on the statement and opens it again.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = [['Buka lagi', 'Selisih yang sudah dijelaskan', 'Hapus buku'], ['Buka semula', 'Perbezaan yang sudah dijelaskan', 'Hapus kira'], ['Open again', 'Differences already explained', 'Write-off']] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R084] ${market} ${lang}: a payout difference explained wrongly is opened again`, async () => {
  const w = words[lang], p = await x.staff('finance', market, '/staff', size), ext = `PAY-${market}-${lang}`, day = new Date(Date.now() - 86400000).toISOString().slice(0, 10), waits = async () => ((await view(p, 'settlements')).variances as Row[]).filter(v => v.ref.includes(ext)); await setLang(p, lang)
  const connection = (await view(p, 'channels')).connections[0].id; await act(p, 'statement.import', { connection, ext, day, declared: -7400, lines: [{ order: 'EXAMPLE-' + lang, kind: 'odd_fee', amount: -7000 }, { order: 'EXAMPLE-' + lang, kind: 'commission', amount: -500 }] })
  for (const v of await waits()) await act(p, 'variance.explain', { id: v.id, note: v.amount === -7000 ? 'Seen in the dispute 4711' : 'Rounded by the marketplace', ...(v.amount === -7000 ? { account: 'write_off' } : {}) }); assert.equal((await waits()).length, 0)
  await p.goto(x.base + '/staff/settlement'); const main = p.locator('main'), side = p.locator('dialog[open]').first(), d = p.locator('dialog[open]').last(); await main.getByText(ext, { exact: true }).first().click(); await side.getByText(w[1], { exact: true }).waitFor(); await side.getByText(w[2]).first().waitFor(); assert.deepEqual(await sound(p, 'the statement'), []); await shot(p, `gap-${lang}-a`)
  const go = side.getByRole('button', { name: new RegExp(`${w[0]}.*EXAMPLE-${lang}`) }).first(); await go.click(); await d.getByRole('textbox').fill('Was a service fee'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `gap-${lang}-b`)
  const r = p.waitForResponse((r: any) => r.url().includes('/do/variance.reopen')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await side.getByText('Seen in the dispute 4711').waitFor({ state: 'detached' }); assert.deepEqual((await waits()).map(v => v.amount), [-7000]); await shot(p, `gap-${lang}-c`)
})
