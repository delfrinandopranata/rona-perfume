// A trade parcel that comes back, on a laptop and a phone: the units are credited, the deposit nobody needs goes back, and a stopped lot is swapped.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>
const dialog = (p: any) => p.locator('dialog[open]').first(), view = (p: any, path: string): Promise<Row> => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
async function act(p: any, op: string, input: Row) { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`[R108.1 R106.1] ${market}: a returned trade parcel, a deposit given back and a stopped lot`, async () => {
  const start = async (who: string) => { const p = await x.staff(who, market, '/staff', size); await setLang(p, 2); await p.reload(); await p.locator('main h1').first().waitFor(); return p }
  const b = await start('buyer'), w = await start('warehouse'), p = await start('finance'), unit = market === 'ID' ? 300000 : 9000, sku = ((await view(b, 'trade')).skus as Row[]).find(k => /^Rona|S01/.test(k.code) || k.id.includes('S01'))!, at = ((ps: Row[]) => ps.find(q => /Senopati/.test(q.name)) ?? ps[0])((await view(w, 'discovery')).places).id, shot = async (q: any, name: string) => { if (process.env.SHOTS) await q.screenshot({ path: `${process.env.SHOTS}${market}-${name}.png`, fullPage: true }) }
  const agreed = async (kind: string, data: Row) => { const d = await act(b, 'doc.save', { kind, subject: '', data }); await act(b, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(p, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }); return d.id as string }
  const account = await agreed('trade_account', { legal_name: 'Example Hotel', territories: [market], rights: 'Gifts', credit_limit: 90000000, contact: 'Fictional', expires: '2031-01-01' }), quote = await agreed('trade_quote', { account, location: at, lines: [`${sku.id}|4|${unit}`], min_units: 1, deposit: 0, lead_days: 1, sample_allowance: 0, artwork: 'A', partial: true, expires: '2030-01-01' })
  await act(b, 'trade.accept', { quote, rev: 1, artwork: 'A', evidence: 'Signed' }); await act(p, 'trade.payment', { quote, kind: 'transfer', amount: 2 * unit, reference: 'TRADE-' + market })
  const reserve = () => act(w, 'trade.reserve', { quote, keep_days: 5, recipients: [{ address: 'Jalan Contoh 1, Kota Contoh', sku: sku.id, qty: 2 }] }); await reserve(); const mine = await view(w, 'trade?quote=' + quote), parcel = mine.parcels?.[0]; assert.ok(parcel, JSON.stringify(mine).slice(0, 600)); await act(w, 'trade.dispatch', { parcel: parcel.id, evidence: 'Courier' })
  await w.goto(x.base + '/staff/trade/quotes/' + quote); await w.getByRole('button', { name: 'Record a return' }).click(); const d = dialog(w); await d.locator('input').first().fill('1'); await d.getByRole('combobox').selectOption('sealed'); await d.getByLabel(/Note/).fill('Refused at the door'); assert.deepEqual(await sound(w, 'the return'), []); await shot(w, 'return')
  await d.locator('button[type=submit]').click(); await d.getByText('wait in quarantine').waitFor(); await d.getByRole('button', { name: 'Close' }).last().click(); await w.getByText('1 came back or got lost').first().waitFor()
  await p.goto(x.base + '/staff/trade/quotes/' + quote); await p.getByRole('button', { name: 'Give deposit back' }).click(); await dialog(p).getByLabel(/Reason/).fill('Fewer guests'); assert.deepEqual(await sound(p, 'the deposit'), []); await shot(p, 'refund'); await dialog(p).locator('button[type=submit]').click()
  await p.waitForTimeout(500); assert.ok(((await view(p, 'approvals')).items as Row[]).some(a => a.op === 'trade.refund'), 'a second person has to agree')
  await reserve(); const next = ((await view(w, 'trade?quote=' + quote)).parcels as Row[]).find(y => y.state === 'reserved')!, m = await start('manager'), lot = ((await view(m, 'lots')).items as Row[]).find(l => l.code === next.lot_code)!; await act(m, 'recall.open', { lot: lot.id, reason: 'Leaking caps' })
  await w.goto(x.base + '/staff/trade?tab=parcels'); await w.goto(x.base + '/staff/trade/quotes/' + quote); await w.getByText('is no longer for sale').first().waitFor(); assert.deepEqual(await sound(w, 'the stopped lot'), []); await shot(w, 'stopped'); await w.getByRole('button', { name: 'Take another lot' }).click(); await dialog(w).locator('button[type=submit]').click(); await dialog(w).locator('[role=alert], [role=status]').first().waitFor(); await shot(w, 'swap')
})
