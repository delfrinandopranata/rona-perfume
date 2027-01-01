// A trade order larger than any one lot: the form reserves it all the same and says that the address gets several parcels.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R108.1] ${market}: one address, two lots`, async () => {
  const start = (who: string) => x.staff(who, market, '/staff', size), b = await start('buyer'), w = await start('warehouse'), f = await start('finance'), s = await start('safety'), l = await start('studio'), sku = ((await view(b, 'trade')).skus as Row[]).find(k => /S03/.test(k.code))!, at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(w, 'discovery')).places).id as string
  const agreed = async (p: any, by: any, kind: string, subject: string, data: Row) => { const d = await act(p, 'doc.save', { kind, subject, data }); await act(p, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(by, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const lot = (await act(w, 'lot.receive', { location: at, sku: sku.id, code: 'SECOND-LOT', ownership: 'own', unit_cost: 1000, expiry: '2031-12-31', good: 6, damaged: 0 })).id; await agreed(l, s, 'lotfile', lot, { batch: 'X', quality: 'pass', retention_sample: 'Shelf A', packaging_copy: 'Edition 1', documents: ['Synthetic certificate'] }); await act(s, 'lot.release', { id: lot, reason: 'Checked' })
  const account = await agreed(b, f, 'trade_account', '', { legal_name: 'Example Hotel', territories: [market], rights: 'Gifts', credit_limit: 90000000, contact: 'Fictional', expires: '2031-01-01' })
  for (const [lang, go, told] of [[0, 'Siapkan paket', 'Satu lot tidak cukup'], [1, 'Tempah bungkusan', 'Satu lot tidak mencukupi'], [2, 'Reserve parcels', 'One lot was not enough']] as const) {
    const quote = await agreed(b, f, 'trade_quote', '', { account, location: at, lines: [`${sku.id}|14|${market === 'ID' ? 300000 : 9000}`], min_units: 1, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2030-01-01' }); await act(b, 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' })
    await setLang(w, lang); await w.goto(x.base + '/staff/trade/quotes/' + quote); await w.getByRole('button', { name: go, exact: true }).click(); const d = dialog(w); await d.locator('select').first().selectOption(sku.id); await d.locator('input[type=number], input[inputmode=numeric]').first().fill('14'); await d.locator('textarea').last().fill('Jalan Contoh 1, Kota Contoh'); await d.locator('button[type=submit]').click(); await d.getByText(told).waitFor({ timeout: 8000 }).catch(async () => { throw new Error(await d.innerText()) }); assert.deepEqual(await sound(w, 'reserved ' + lang), [])
    if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}${market}-told-${lang}.png` })
    await d.getByRole('button').last().click(); await w.locator('main').getByText('Lot SECOND-LOT').waitFor(); await w.locator('main').getByText('Lot S03-A3').waitFor(); assert.deepEqual(await sound(w, 'parcels ' + lang), []); if (process.env.SHOTS) await w.screenshot({ path: `${process.env.SHOTS}${market}-parcels-${lang}.png`, fullPage: true })
    for (const q of (await view(w, 'trade?quote=' + quote)).parcels) await act(w, 'trade.release', { parcel: q.id, reason: 'Example over' })
  }
})
