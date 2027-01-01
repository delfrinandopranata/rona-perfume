// Trade quotes that a buyer accepted: the start page names them, and the list says which still need parcels or a deposit.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: accepted quotes that still need something come first`, async () => {
  const b = await x.staff('buyer', market, '/staff', size), w = await x.staff('warehouse', market, '/staff', size), p = await x.staff('finance', market, '/staff', size), unit = market === 'ID' ? 300000 : 9000, sku = ((await view(b, 'trade')).skus as Row[]).find(k => /S01/.test(k.code))!, at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(w, 'discovery')).places).id
  const agreed = async (kind: string, data: Row) => { const d = await act(b, 'doc.save', { kind, subject: '', data }); await act(b, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(p, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const quote = async (name: string, deposit: number, yes = true) => { const account = await agreed('trade_account', { legal_name: name, territories: [market], rights: 'Gifts', credit_limit: 90000000, contact: 'Fictional', expires: '2031-01-01' }), id = await agreed('trade_quote', { account, location: at, lines: [`${sku.id}|4|${unit}`], min_units: 1, deposit, lead_days: 5, sample_allowance: 0, artwork: 'A', partial: true, expires: '2030-01-01' }); if (yes) await act(b, 'trade.accept', { quote: id, rev: 1, artwork: 'A', evidence: 'Signed' }); return id }
  const first = await quote('Hotel One', 0); await act(w, 'trade.reserve', { quote: first, keep_days: 5, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: sku.id, qty: 1 }] }); await quote('Hotel Two', unit); await quote('Hotel Three', 0, false)
  for (const [lang, job, units, due, unpaid] of [[0, 'Penawaran grosir disetujui yang belum disiapkan', '3 unit belum disiapkan', 'Uang muka grosir yang belum diterima', 'Uang muka belum lunas'], [1, 'Sebut harga borong dipersetujui yang belum disediakan', '3 unit belum disediakan', 'Deposit borong yang belum diterima', 'Deposit belum dibayar'], [2, 'Accepted trade quotes to prepare', '3 units to prepare', 'Trade deposits not received yet', 'Deposit not paid']] as const) for (const [who, page, title, told] of [['warehouse', w, job, units], ['finance', p, due, unpaid]] as const) {
    await setLang(page, lang); await page.goto(x.base + '/staff'); const link = page.locator('main a', { hasText: title }).first(); await link.waitFor(); assert.deepEqual(await sound(page, `${who} start ${lang}`), []); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}${market}-prep-start-${who}-${lang}.png`, fullPage: true })
    await link.click(); await page.locator('main').getByText(told).first().waitFor(); assert.deepEqual(await sound(page, `${who} quotes ${lang}`), []); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}${market}-prep-${who}-${lang}.png`, fullPage: true })
    await page.locator('main').getByText(unpaid).first().waitFor()
    if (who === 'finance') { const all: string[] = await page.locator('main tbody tr').allInnerTexts(); assert.match(all.at(-1)!, /Hotel Three/, 'nobody waits for that one yet'); assert.equal(all.length, 3) }
  }
})
