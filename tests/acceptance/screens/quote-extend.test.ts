// An accepted trade order is given more time. One that has ended starts a new quote for what is left, with open prices.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }
const words = [['Perpanjang masa berlaku', 'Alasan', 'Penawaran baru untuk sisanya', /^Uang muka/], ['Lanjutkan tempoh sah', 'Sebab', 'Sebut harga baharu untuk bakinya', /^Deposit/], ['Give more time', 'Reason', 'New quote for the rest', /^Deposit/]] as const

for (const [market, size, lang] of [['ID', undefined, 0], ['MY', small, 1], ['MY', small, 2]] as const) test(`[R106] ${market} ${lang}: more time for an order, or a new quote for the rest`, async () => {
  const w = words[lang], b = await x.staff('buyer', market, '/staff', size), f = await x.staff('finance', market, '/staff', size), sku = ((await view(b, 'trade')).skus as Row[]).find(k => /S01/.test(k.code))!, at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(b, 'organisation')).locations.filter((l: Row) => l.kind === 'store' && l.state === 'active')).id as string, shot = async (n: string) => { if (process.env.SHOTS) await b.screenshot({ path: `${process.env.SHOTS}ext-${lang}-${n}.png` }) }
  const agreed = async (kind: string, data: Row) => { const d = await act(b, 'doc.save', { kind, subject: '', data }); await act(b, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(f, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const account = await agreed('trade_account', { legal_name: 'Example Hotel', territories: [market], rights: 'Gifts', credit_limit: 90000000, contact: 'Fictional', expires: '2031-01-01' }), quote = await agreed('trade_quote', { account, location: at, lines: [`${sku.id}|4|${market === 'ID' ? 300000 : 9000}`], min_units: 1, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2030-01-01' })
  await act(b, 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); await setLang(b, lang); await b.goto(x.base + '/staff/trade/quotes/' + quote)
  const d = b.locator('dialog[open]').last(); await b.getByRole('button', { name: w[0] }).click(); await d.locator('input[type=date]').fill('2030-03-01'); await d.getByLabel(w[1]).fill('The hotel opens later'); assert.deepEqual(await sound(b, 'more time'), []); await shot('a')
  const asked = b.waitForResponse((r: any) => r.url().includes('/do/trade.extend')); await d.locator('button[type=submit]').click(); const a = await (await asked).json(); assert(a.pending ?? a.result?.pending, JSON.stringify(a)); await d.getByRole('button').last().click(); await d.waitFor({ state: 'detached' }); await b.locator('main a[href="/staff/approvals"]').waitFor(); assert.deepEqual(await sound(b, 'it waits'), []); await shot('b')
  await act(f, 'approval.decide', { id: a.pending ?? a.result.pending, accept: true, reason: 'Agreed' }); assert.equal((await view(b, 'trade?quote=' + quote)).quotes.find((q: Row) => q.id === quote).expires, Date.parse('2030-03-02T00:00:00Z'))
  // The same order once its last day has passed.
  await b.route(/\/staff\/trade\?/, async (r: any) => { const res = await r.fetch(), body = await res.json(); for (const q of body.quotes) if (q.id === quote) { q.expired = true; q.expires = Date.now() - 86400000 } await r.fulfill({ response: res, json: body }) })
  await b.reload(); const rest = b.getByRole('button', { name: w[2] }); await rest.waitFor(); assert.equal(await b.getByRole('button', { name: w[0] }).count(), 0); assert.deepEqual(await sound(b, 'it has ended'), []); await shot('c')
  await rest.click(); const n = d.locator('fieldset input'); assert.equal(await n.first().inputValue(), '4'); assert.equal(await n.nth(1).inputValue(), '', 'the price is open'); assert.equal(await d.locator('fieldset select').first().inputValue(), sku.id); assert.deepEqual(await sound(b, 'the rest'), []); await shot('d')
  await n.nth(1).fill(market === 'ID' ? '310000' : '95'); await d.locator('input[type=date]').fill('2030-06-01'); await d.getByLabel(w[3]).first().fill('0'); const saved = b.waitForResponse((r: any) => r.url().includes('/do/doc.save')); await d.locator('button[type=submit]').click(); const s = await (await saved).json(), id = s.id ?? s.result?.id; assert(id, JSON.stringify(s)); await b.waitForURL('**/staff/trade/quotes/' + id); await b.unrouteAll({ behavior: 'ignoreErrors' })
})
