// Agreements that end soon: the start page names each kind, and the list behind it starts with the one that ends first.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
type Row = Record<string, any>

async function act(p: any, op: string, input: Row) { const [ok, a] = await p.evaluate(async ([op, input]: any) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(input) }); return [r.ok, await r.json()] }, [op, input]); assert.ok(ok, op + ' ' + JSON.stringify(a)); return a }

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: agreements that end soon lead to their list`, async () => {
  const b = await x.staff('buyer', market, '/staff', size), p = await x.staff('finance', market, '/staff', size), c = await x.staff('channels', market, '/staff', size), o = await x.staff('owner', market, '/staff', size), day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
  const agreed = async (by: any, yes: any, kind: string, subject: string, data: Row) => { const d = await act(by, 'doc.save', { kind, subject, data }); await act(by, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); await act(yes, 'doc.move', { id: d.id, rev: 1, to: 'approved', reason: 'Checked' }) }
  for (const [name, n] of [['Hotel Soon', 20], ['Hotel Later', 300], ['Hotel Next', 9]] as const) await agreed(b, p, 'trade_account', '', { legal_name: name, territories: [market], rights: 'Gifts', credit_limit: 90000000, contact: 'Fictional', expires: day(n) })
  await agreed(c, o, 'contract', 'shopee', { provider: 'shopee', market, integration: 'own_seller', document: 'Example paper', version: '1', captured: day(-1), operations: ['order_read'], expires: day(20) })
  for (const [lang, account, paper] of [[0, 'Akun bisnis: segera berakhir atau sudah berakhir', 'Bukti API marketplace: segera berakhir atau sudah berakhir'], [1, 'Akaun perniagaan: akan tamat atau sudah tamat', 'Bukti API marketplace: akan tamat atau sudah tamat'], [2, 'Trade account: ends soon or has ended', 'Marketplace API evidence: ends soon or has ended']] as const) for (const [who, page, title] of [['buyer', b, account], ['channels', c, paper]] as const) {
    const shot = async (name: string) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}${market}-ending-${name}-${who}-${lang}.png`, fullPage: true }) }
    await setLang(page, lang); await page.goto(x.base + '/staff'); const link = page.locator('main a', { hasText: title }); await link.waitFor(); assert.deepEqual(await sound(page, `${who} start ${lang}`), []); await shot('start')
    await link.click(); await page.locator('main tbody tr').first().waitFor(); assert.deepEqual(await sound(page, `${who} list ${lang}`), []); await shot('list')
    if (who === 'buyer') { const rows: string[] = await page.locator('main tbody tr').allInnerTexts(); assert.match(rows[0], /Hotel Next/); assert.match(rows[1], /Hotel Soon/) }
  }
})
