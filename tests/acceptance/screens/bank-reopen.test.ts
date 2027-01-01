// Finance booked a bank line as rent, sees the mistake and opens the line again.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const words = [['Buka lagi', 'Cocok'], ['Buka semula', 'Sepadan'], ['Open again', 'Matched']] as const
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path), shot = async (p: any, name: string) => { if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}${name}.png` }) }
async function act(p: any, op: string, input: Row) { const a = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }), got = await r.json(); return r.ok ? got : { error: got } }, [op, input]); assert.ok(!a.error, op + ' ' + JSON.stringify(a.error)); return a }

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R109] ${market} ${lang}: a bank line booked wrongly is opened again`, async () => {
  const w = words[lang], p = await x.staff('finance', market, '/staff', size), ref = `KONTOH TRANSFER ${market}${lang}`, day = new Date(Date.now() - 86400000).toISOString().slice(0, 10), bank = async () => ((await view(p, 'settlements')).bank as Row[]).find(b => b.reference === ref)!; await setLang(p, lang)
  await act(p, 'bank.import', { account: 'MAIN', rows: [{ reference: ref, amount: -500000, day }] }); await act(p, 'bank.book', { bank: (await bank()).id, as: 'rent', note: 'Rent' }); await p.goto(x.base + '/staff/payments?part=bank')
  const main = p.locator('main'), fold = main.locator('details').filter({ hasText: w[1] }).first(), d = p.locator('dialog[open]').last(), go = main.getByRole('button', { name: new RegExp(`${w[0]}.*${ref}`) }); await fold.locator('summary').first().click(); await go.waitFor(); assert.deepEqual(await sound(p, 'the matched lines'), []); await go.scrollIntoViewIfNeeded(); await shot(p, `bank-${lang}-a`)
  await go.click(); await d.getByRole('textbox').fill('Booked as rent by mistake'); assert.deepEqual(await sound(p, 'the form'), []); await shot(p, `bank-${lang}-b`); const r = p.waitForResponse((r: any) => r.url().includes('/do/bank.reopen')); await d.locator('button[type=submit]').click(); assert.equal((await r).status(), 200); await d.waitFor({ state: 'detached' })
  await main.getByText(ref, { exact: true }).first().waitFor(); await go.waitFor({ state: 'detached' }); assert.equal((await bank()).state, 'open'); await shot(p, `bank-${lang}-c`)
})
