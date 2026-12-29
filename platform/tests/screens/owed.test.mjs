// Finance reads who still has to pay and what still has to be paid. On a phone and a laptop, in three languages.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), axe = require.resolve('axe-core/axe.min.js'), trouble = [], shots = process.env.SHOTS
let base = process.env.BASE_URL, browser, server
before(async () => {
  if (!process.env.BASE_URL) { server = await serve(); base = server.base }
  let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  browser = await chromium.launch()
})
after(async () => { await browser?.close(); server?.stop() })
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const fits = async (p, name) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' runs off the side'); await p.addScriptTag({ path: axe }); const bad = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].html)); assert.deepEqual(bad, [], name); if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

for (const [market, lang, width, title, none, late] of [['ID', '0', 390, 'Piutang dan utang', 'Tidak ada yang belum dibayar.', 'Lewat jatuh tempo'], ['MY', '1', 390, 'Belum terima dan hutang', 'Tiada yang belum dibayar.', 'Lewat tarikh akhir'], ['ID', '2', 1280, 'Money owed', 'Nothing is waiting to be paid.', 'Overdue']]) test(`${market} ${lang} ${width}: who owes and what is owed`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message))
  // The example shop has settled everything. The first answer is its own, the second is made up. What the server says is tested in owed.test.ts.
  let made = null
  await p.route('**/api/v1/staff/owed*', async r => { const a = await r.fetch(), x = await a.json(); await r.fulfill({ response: a, json: made ? { ...x, ...made } : { ...x, customers: [], markets: [], suppliers: [], dispute: 0, ahead: 0, in: { total: 0, old: 0 }, out: { total: 0, late: 0, week: 0 } } }) })
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/owed')}`); await p.getByRole('heading', { level: 1, name: title }).waitFor(); await p.getByText(none).waitFor(); assert.equal(await p.getByRole('table').count(), 0)
  const k = market === 'ID' ? 1000000 : 10000
  made = {
    customers: [{ id: 'dc_1', name: 'Example Hotel and Residences', owed: 9 * k, parts: [4 * k, 3 * k, 0, 2 * k], oldest: day(-120) }, { id: 'dc_2', name: null, owed: k, parts: [0, 0, 0, k], oldest: null }],
    markets: [{ id: 'shopee', owed: 5 * k, old: k, paper: 2 * k, paper_day: day(-4), total: 7 * k }, { id: 'lazada', owed: 0, old: 0, paper: k, paper_day: day(-1), total: k }],
    suppliers: [{ id: 'dc_3', name: 'Example House Supply', late: 3 * k, week: 2 * k, later: k, undated: 0, credit: -k, consigned: 2 * k, next: day(-3), total: 7 * k }],
    dispute: k, ahead: k, in: { total: 18 * k, old: 7 * k }, out: { total: 7 * k, late: 3 * k, week: 2 * k }
  }
  await p.reload(); await p.getByText('Example Hotel and Residences').waitFor(); assert.equal(await p.getByRole('table').count(), 3); assert.ok(await p.getByText(late, { exact: true }).filter({ visible: true }).count() >= 1)
  for (const to of ['/staff/trade', '/staff/settlement', '/staff/partners']) assert.ok(await p.locator(`main a[href="${to}"]`).count() >= 1, to)
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV|Unduh|Muat|Download/i }).first().click()]); assert.match(file.suggestedFilename(), /^rona-owed-(ID|MY)-20\d\d-\d\d-\d\d\.csv$/)
  // The file adds up to both totals, in whole rupiah and ringgit, and holds words, never keys.
  const rows = readFileSync(await file.path(), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n').map(l => l.slice(1, -1).split('","')), sums = new Map(); assert.equal(rows[0].length, 5); for (const r of rows.slice(1)) sums.set(r[0], (sums.get(r[0]) ?? 0) + Number(r[3]) * (market === 'MY' ? 100 : 1)); assert.deepEqual([...sums.values()], [18 * k, 7 * k]); assert.ok(rows.flat().every(x => !/^[a-z]+\.[a-z_0-9]+$/.test(x)))
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(sa|of|ow|pf)\.[a-z]+/); await fits(p, `owed-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, sent] of [['ID', '0', 390, 'Rincian saldo', 'Barang dikirim · 120 × Pagi 30 ml'], ['MY', '1', 390, 'Penyata akaun', 'Barang dihantar · 120 × Pagi 30 ml'], ['ID', '2', 1280, 'Statement of account', 'Goods sent · 120 × Pagi 30 ml']]) test(`${market} ${lang} ${width}: the statement of a trade customer, on the screen and on paper`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(), asked = []; p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000000 : 10000
  // The example company has no trade customer, so the answer is made up. What the server says is tested in statement.test.ts.
  await p.route('**/api/v1/staff/trade.statement*', async r => { const q = new URL(r.request().url()).searchParams; asked.push(q.get('from')); await r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', today: day(0), from: q.get('from') ?? day(-89), to: q.get('to') ?? day(0), seller: 'Rona Example', customer: 'Example Hotel and Residences', account: 'dc_1', opening: -k, closing: 6 * k, sent: 12 * k, back: -k, paid: -4 * k, items: [
    { id: 'a', day: day(-40), what: 'sent', sku: 's', name: 'Pagi', volume_ul: 30000, kind: 'bottle', qty: 120, parcels: 12, paper: null, amount: 12 * k, balance: 11 * k }, { id: 'b', day: day(-30), what: 'back', sku: 's', name: 'Pagi', volume_ul: 30000, kind: 'bottle', qty: 10, parcels: 1, paper: null, amount: -k, balance: 10 * k }, { id: 'c', day: day(-3), what: 'paid', sku: null, qty: 0, parcels: 1, paper: 'TRANSFER-2026-1', amount: -5 * k, balance: 5 * k }, { id: 'd', day: day(-1), what: 'returned', sku: null, qty: 0, parcels: 1, paper: null, amount: k, balance: 6 * k }] } }) })
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/trade/statement/dc_1')}`); await p.getByRole('heading', { level: 1, name: 'Example Hotel and Residences' }).waitFor(); await p.getByText(title).first().waitFor(); await p.getByText(sent).waitFor(); await p.getByText('TRANSFER-2026-1').waitFor()
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV|Unduh|Muat|Download/i }).first().click()]), rows = readFileSync(await file.path(), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n'); assert.equal(rows.length, 7); assert.ok(rows.at(-1).includes(String(6 * k / (market === 'MY' ? 100 : 1))))
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(sa|of|ow|pf)\.[a-z]+/); await fits(p, `statement-${market}-${lang}-${width}`); await p.locator('main input[type=date]').first().fill(day(-10)); await p.locator('main form button[type=submit]').click(); await p.waitForURL('**from=' + day(-10) + '*'); await p.getByText('TRANSFER-2026-1').waitFor(); assert.equal(asked.at(-1), day(-10))
  await p.emulateMedia({ media: 'print' }); assert.equal(await p.locator('main form').isVisible(), false); assert.equal(await p.locator('main button').filter({ visible: true }).count(), 0); if (shots) await p.pdf({ path: `${shots}/statement-${market}-${lang}.pdf`, format: 'A4', printBackground: true }); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, short] of [['ID', '0', 390, 'Pembayaran ke depan', 'Uang di bank tidak cukup'], ['MY', '1', 390, 'Bayaran akan datang', 'Wang di bank tidak cukup'], ['ID', '2', 1280, 'Payments ahead', 'runs short']]) test(`${market} ${lang} ${width}: what has to be paid in the next weeks`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000000 : 10000
  // The first answer is the example shop's own, the second is made up. What the server says is tested in cash.test.ts.
  let made = null; await p.route('**/api/v1/staff/cash*', async r => { const a = await r.fetch(), x = await a.json(); await r.fulfill({ response: a, json: made ? { ...x, ...made } : x }) })
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/payments-ahead')}`); await p.getByRole('heading', { level: 1, name: title }).waitFor(); await p.getByRole('table').first().waitFor()
  let left = 40 * k; const row = (part, i, bills, goods) => ({ id: part + i, part, from: part === 'late' ? null : day(i * 7), to: part === 'late' ? null : day(i * 7 + 6), bills: bills * k, goods: goods * k, left: left -= (bills + goods) * k })
  made = { bank: 40 * k, hand: 3 * k, way: 5 * k, unplaced: { n: 2, amount: 4 * k }, rows: [row('late', 0, 4, 0), ...[[6, 0], [8, 5], [0, 0], [0, 12], [9, 0], [0, 0], [3, 0], [0, 0]].map(([b, g], i) => row('week', i, b, g))], out: 47 * k, left: -7 * k, short: { part: 'week', from: day(28), gap: 7 * k }, later: 6 * k, open: ['unbilled', 'consigned', 'tax', 'bill', 'goods', 'credit'].map((of, i) => ({ of, amount: (of === 'credit' ? -1 : i + 1) * k })), items: [{ id: 'a', of: 'bill', number: 'EX-1201', supplier: 'Example House Supply', day: day(-3), late: true, amount: 4 * k }, { id: 'b', of: 'goods', number: 'PO-000012', supplier: 'Example Glass and Boxes', day: day(-2), late: true, amount: 6 * k }, { id: 'c', of: 'goods', number: 'PO-000014', supplier: null, day: day(9), late: false, amount: 5 * k }] }
  await p.reload(); await p.getByText('Example House Supply').waitFor(); await p.getByText(short).waitFor(); assert.ok(await p.locator('main a[href="/staff/payments?part=bank"]').count() >= 1)
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV|Unduh|Muat|Download/i }).first().click()]), rows = readFileSync(await file.path(), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n').map(l => l.slice(1, -1).split('","')); assert.equal(rows.length, 10); assert.equal(Number(rows.at(-1)[3]) * (market === 'MY' ? 100 : 1), -7 * k)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(wk|of|ow|pf|nav)\.[a-z]+/); await fits(p, `cash-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, dearer] of [['ID', '0', 390, 'Perubahan biaya beli', 'Lebih mahal'], ['MY', '1', 390, 'Perubahan kos belian', 'Lebih mahal'], ['ID', '2', 1280, 'Cost changes', 'Dearer']]) test(`${market} ${lang} ${width}: products that got dearer or cheaper to buy`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000 : 10
  // Made up. What the server says is tested in costs.test.ts.
  await p.route('**/api/v1/staff/costs*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', up: 1, down: 1, extra: 1100 * k, items: [{ id: 's1', name: 'Example Amber', kind: 'partner', volume_ul: 50000, supplier: 'Example House Supply', cost: 250 * k, before: 200 * k, rise: 2500, since: day(-20), units: 30, extra: 1500 * k, price: 500 * k, next: { cost: 260 * k, order: 'PO-000014' } }, { id: 's2', name: 'Example Citrus', kind: 'partner', volume_ul: 100000, supplier: null, cost: 90 * k, before: 100 * k, rise: -1000, since: day(-9), units: 40, extra: -400 * k, price: null, next: null }] } }))
  await p.goto(`${base}/__dev/login?as=buyer&market=${market}&to=${encodeURIComponent('/staff/partners?part=costs')}`); await p.getByText('Example Amber').first().waitFor(); await p.getByText(dearer, { exact: true }).first().waitFor(); assert.ok(await p.getByText(title, { exact: true }).count() >= 1); assert.ok(await p.getByText('+25%').count() >= 1)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(cc|of|pt|hs|nav)\.[a-z]+/); await fits(p, `costs-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, stopped] of [['ID', '0', 390, 'Siapa membeli apa', 'Berhenti membeli'], ['MY', '1', 390, 'Siapa membeli apa', 'Berhenti membeli'], ['ID', '2', 1280, 'Who buys what', 'Stopped buying']]) test(`${market} ${lang} ${width}: what each trade customer bought`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000000 : 10000, top = { name: 'Pagi', kind: 'bottle', volume_ul: 30000, units: 120 }
  // Made up. What the server says is tested in buyers.test.ts.
  await p.route('**/api/v1/staff/trade.buyers*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', from: day(-364), recent: day(-89), net: 60 * k, margin: 24 * k, now: 20 * k, was: 25 * k, quiet: 1, items: [{ id: 'a', name: 'Example Hotel and Residences', buys: true, net: 45 * k, margin: 18 * k, units: 450, now: 20 * k, was: 10 * k, last: day(-4), top }, { id: 'b', name: 'Example Office', buys: true, net: 15 * k, margin: 6 * k, units: 150, now: 0, was: 15 * k, last: day(-101), top }, { id: 'c', name: 'Example Club', buys: true, net: 0, margin: 0, units: 0, now: 0, was: 0, last: null, top: null }] } }))
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/trade')}`); await p.getByRole('tab', { name: title }).click(); await p.getByText('Example Hotel and Residences').waitFor(); assert.equal(await p.getByText(stopped, { exact: true }).filter({ visible: true }).count(), 1); assert.ok(await p.getByText('40%').count() >= 1)
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV/ }).first().click()]); assert.equal(readFileSync(await file.path(), 'utf8').trim().split('\r\n').length, 4)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(wb|of|pt|tr|nav)\.[a-z]+/); await fits(p, `buyers-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, rent] of [['ID', '0', 390, 'Laba per bulan', 'Belum ada sewa atau gaji'], ['MY', '1', 390, 'Untung bulanan', 'Belum ada sewa atau gaji'], ['ID', '2', 1280, 'Profit by month', 'The books hold no rent']]) test(`${market} ${lang} ${width}: the profit of each month`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000000 : 10000
  // Made up. What the server says is tested in profit.test.ts.
  const month = (ym, state, sales, goods, fees, running) => ({ ym, state, sales: sales * k, goods: goods * k, gross: (sales + goods) * k, fees: fees * k, running: running * k, result: (sales + goods + fees + running) * k }), sum = month('', '', 170, -70, -14, -46)
  await p.route('**/api/v1/staff/profit*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', now: '2026-12', last: '2026-11', rent: false, suspense: 2 * k, total: sum, months: [month('2026-12', 'now', 30, -13, -2, -20), month('2026-11', 'open', 80, -32, -7, -13), month('2026-10', 'closed', 60, -25, -5, -13)], accounts: [{ id: 'revenue', group: 'sales', total: 150 * k, now: 25 * k, last: 70 * k }, { id: 'revenue:trade', group: 'sales', total: 20 * k, now: 5 * k, last: 10 * k }, { id: 'cogs', group: 'goods', total: -70 * k, now: -13 * k, last: -32 * k }, { id: 'fees:commission', group: 'fees', total: -14 * k, now: -2 * k, last: -7 * k }, { id: 'expense:marketing', group: 'running', total: -46 * k, now: -20 * k, last: -13 * k }] } }))
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/profit')}`); await p.getByRole('heading', { level: 1, name: title }).waitFor(); await p.getByText(rent).waitFor(); assert.equal(await p.getByRole('table').count(), 2); assert.equal(await p.locator('main a[href="/staff/books?ym=2026-11"]').count(), 1)
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV/ }).first().click()]); assert.equal(readFileSync(await file.path(), 'utf8').trim().split('\r\n').length, 4)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(pl|of|pt|ac|nav)\.[a-z]+/); await fits(p, `profit-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, none] of [['ID', '0', 390, 'Dari set ke botol', 'Belum ada set coba'], ['MY', '1', 390, 'Daripada set ke botol', 'Belum ada set cuba'], ['ID', '2', 1280, 'From set to bottle', 'No discovery set']]) test(`${market} ${lang} ${width}: what became of the discovery sets`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000 : 10
  // Made up. What the server says is tested in sets.test.ts.
  const one = (bottle, coming, open, lapsed, back) => ({ sold: bottle + coming + open + lapsed + back, bottle, coming, open, lapsed, back, sales: bottle * 310 * k }); let made = { currency: market === 'ID' ? 'IDR' : 'MYR', ...one(0, 0, 0, 0, 0), days: null, months: [], kits: [], scents: [] }
  await p.route('**/api/v1/staff/sets*', r => r.fulfill({ json: made })); await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/discovery?part=bottles')}`); await p.getByText(none).waitFor(); assert.equal(await p.getByRole('table').count(), 0)
  made = { ...made, ...one(41, 2, 27, 58, 3), days: 16, months: [{ ym: '2026-12', ...one(4, 2, 18, 0, 0) }, { ym: '2026-11', ...one(13, 0, 9, 17, 1) }, { ym: '2026-10', ...one(24, 0, 0, 41, 2) }], kits: [{ id: 'a', name: 'Trio Pagi', code: 'D01', ...one(30, 2, 20, 30, 2) }, { id: 'b', name: 'Trio Malam', code: 'D02', ...one(11, 0, 7, 28, 1) }], scents: [{ id: 'x', name: 'Pagi di Ubud', n: 22, sales: 22 * 310 * k }, { id: 'y', name: 'Hujan Kota', n: 19, sales: 19 * 310 * k }] }
  await p.reload(); await p.getByRole('table').first().waitFor(); assert.equal(await p.getByRole('table').count(), 3); assert.ok(await p.getByText('31%').count() >= 1, 'the share is of all sets, so a young month does not show 100%'); assert.equal(await p.getByRole('link', { name: title }).count() + await p.getByRole('tab', { name: title }).count(), 1)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(sb|ds|f|nav)\.[a-z]+/); await fits(p, `sets-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})
test('a cashier is not offered the sales of the sets', async () => {
  const c = await browser.newContext(), p = await c.newPage(); p.setDefaultTimeout(12000); const asked = []; p.on('request', r => { if (r.url().includes('/staff/sets')) asked.push(r.url()) })
  await p.goto(`${base}/__dev/login?as=cashier&market=ID&to=${encodeURIComponent('/staff/discovery?part=bottles')}`); await p.getByRole('heading', { level: 1 }).waitFor(); await p.waitForLoadState('networkidle'); assert.equal(await p.locator('a[href*="part=bottles"]').count(), 0); assert.deepEqual(asked, []); await c.close()
})

for (const [market, lang, width, show, title, runs] of [['ID', '0', 390, 'Tampilkan aroma baru', 'Awal aroma baru', 'sejauh ini'], ['MY', '1', 390, 'Tunjukkan wangian baharu', 'Permulaan wangian baharu', 'setakat ini'], ['ID', '2', 1280, 'Show new scents', 'How new scents start', 'so far']]) test(`${market} ${lang} ${width}: how new scents start`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000 : 10, w = (units, on = false) => ({ units, runs: on })
  // Made up. What the server says is tested in fresh.test.ts.
  const one = (id, name, house, start, days, first, units, stores, stock) => ({ id, name, house, came: day(-(days ?? 6) - 5), start, days, first, units, sales: units * 340 * k, stores, stock })
  await p.route('**/api/v1/staff/fresh*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', weeks: [4, 8, 12], items: [one('a', 'Hujan Kota', 'Rona', day(-9), 10, [w(14, true), null, null], 14, 2, 46), one('b', 'Pagi di Ubud', 'Rona', day(-49), 50, [w(38), w(61, true), null], 61, 3, 20), one('c', 'Example Oud Reserve', 'Example House', day(-200), 201, [w(9), w(15), w(17)], 29, 3, 31), one('d', 'Senja', 'Rona', null, null, [null, null, null], 0, 0, 24)] } }))
  await p.goto(`${base}/__dev/login?as=owner&market=${market}&to=${encodeURIComponent('/staff/performance')}`); await p.getByRole('button', { name: show, exact: true }).click(); const table = p.getByRole('table', { name: title, exact: true }); await table.waitFor(); assert.equal(await table.getByText(runs).filter({ visible: true }).count(), 2)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(fw|pf|f)\.[a-z]+/); await table.scrollIntoViewIfNeeded(); await fits(p, `fresh-${market}-${lang}-${width}`); if (shots) await table.screenshot({ path: `${shots}/fresh-table-${lang}.png` }); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, list, never, fine] of [['ID', '0', 390, 'Lama tidak dihitung', 'Hitung ini dulu', 'Belum pernah', 'Semua barang sudah dihitung'], ['MY', '1', 390, 'Lama tidak dikira', 'Kira ini dahulu', 'Belum pernah', 'Semua barang sudah dikira'], ['ID', '2', 1280, 'Not counted lately', 'Count these first', 'Never', 'Everything was counted']]) test(`${market} ${lang} ${width}: what nobody has counted for a while`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const at = n => Date.now() - n * 86400000, asked = []; let empty = false
  // Made up, because the example goods have just come in. What the server says is tested in uncounted.test.ts.
  const place = (id, name, lots, done, late, counts, exact, short, over) => ({ id, name, lots, done, late, counts, exact, short, over }), lot = (n, name, code, store, counted, came) => ({ id: 'p:' + n, place: 'p', store, lot: 'lt_' + n, code, volume_ul: 30000, kind: 'bottle', name, field: 'fresh', counted, came })
  await p.route('**/api/v1/staff/uncounted*', r => { asked.push(new URL(r.request().url()).searchParams.get('days')); return r.fulfill({ json: { days: 60, late: empty ? 0 : 212, items: empty ? [] : [lot(1, 'Pagi di Ubud', 'PG-0412', 'Senopati', null, at(190)), lot(2, 'Hujan Kota', 'HK-0390', 'Seminyak Beach Walk', at(140), at(230)), lot(3, 'Senja', 'SJ-0021', 'Senopati', at(71), at(80))], places: [place('a', 'Senopati', 64, 21, 38, 24, 22, 3, 0), place('b', 'Seminyak Beach Walk', 41, 30, 9, 33, 32, 0, 1), place('c', 'Example Warehouse', 90, 88, 0, 0, 0, 0, 0)] } }) })
  await p.goto(`${base}/__dev/login?as=manager&market=${market}&to=${encodeURIComponent('/staff/transfers')}`); await p.getByText(title, { exact: true }).filter({ visible: true }).first().click(); await p.getByRole('table', { name: list }).waitFor(); assert.equal(await p.getByRole('table').count(), 2); assert.ok(await p.getByText(never, { exact: true }).filter({ visible: true }).count()); assert.ok(await p.getByText('92%').filter({ visible: true }).count()); assert.equal(await p.locator('main a[href="/staff/lots/lt_2"]').count(), 1)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(nc|ro|f|ct)\.[a-z]+/); await fits(p, `uncounted-${market}-${lang}-${width}`)
  empty = true; await p.locator('main select').selectOption('90'); await p.getByText(fine).waitFor(); assert.equal(asked.at(-1), '90'); assert.deepEqual(trouble, []); await c.close()
})

for (const [market, lang, width, title, bad] of [['ID', '0', 390, 'Sisa per harga', 'Harga yang tidak menyisakan apa-apa: 1'], ['MY', '1', 390, 'Baki setiap harga', 'Harga yang tidak meninggalkan apa-apa: 1'], ['ID', '2', 1280, 'What each price leaves', 'Prices that leave nothing: 1']]) test(`${market} ${lang} ${width}: what each price leaves`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 1000 : 10
  // Made up, so that every kind of line shows. What the server says is tested in leaves.test.ts.
  const one = (n, name, kind, ml, pays, tax, cost, more = {}) => { const left = tax === null || cost === null ? null : pays - tax - cost; return { id: 'l' + n, sku: 'sk_' + n, name, code: 'S0' + n, kind, volume_ul: ml * 1000, place: null, channel: '*', pays: pays * k, tax: tax === null ? null : tax * k, cost: cost === null ? null : cost * k, left: left === null ? null : left * k, share: left === null ? null : Math.round(left / (pays - tax) * 10000), fees: false, why: null, ...more } }
  await p.route('**/api/v1/staff/leaves*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', prices: 312, loses: 1, thin: 1, open: 1, middle: 7100, over: 7, items: [one(1, 'Example Oud Reserve', 'partner', 50, 900, 89, 840, { place: 'Seminyak Beach Walk' }), one(2, 'Pagi di Ubud', 'vial', 2, 45, 4, 34), one(3, 'Hujan Kota', 'bottle', 30, 395, 39, 60, { channel: market === 'ID' ? 'shopee-id' : 'shopee-my', fees: true }), one(4, 'Senja', 'bottle', 30, 389, 39, null, { why: 'cost' })] } }))
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/prices?part=leaves')}`); await p.getByRole('table', { name: title }).waitFor(); await p.getByText(bad).waitFor(); assert.equal(await p.locator('main a[href="/staff/variants/sk_3"]').count(), 1)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(lv|price|f|nav)\.[a-z]+/); await fits(p, `leaves-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})
for (const [market, lang, width, show, title, up] of [['ID', '0', 390, 'Bandingkan toko', 'Toko berdampingan', 'Naik 12%'], ['MY', '1', 320, 'Bandingkan kedai', 'Kedai sebelah-menyebelah', 'Naik 12%'], ['ID', '2', 1280, 'Compare the stores', 'Stores side by side', 'Up 12%']]) test(`${market} ${lang} ${width}: the stores side by side`, async () => {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang); const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); const k = market === 'ID' ? 100000 : 3500
  // Made up. What the server says is tested in stores.test.ts.
  const one = (id, name, orders, units, sales, before, till, back) => ({ id, name, orders, units, sales, before, till, back, left: Math.round(sales * 0.55), net: Math.round(sales * 0.9) })
  await p.route('**/api/v1/staff/stores?*', r => r.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', from: day(-29), to: day(0), before: { from: day(-59), to: day(-30) }, sales: 2830 * k, items: [one('a', 'Senopati', 310, 418, 1680 * k, 1500 * k, 1010 * k, 6), one('b', 'Seminyak Village and Garden', 205, 251, 1150 * k, 1290 * k, 1150 * k, 0), { ...one('c', 'Kota Baru', 0, 0, 0, 0, 0, 0) }] } }))
  await p.goto(`${base}/__dev/login?as=finance&market=${market}&to=${encodeURIComponent('/staff/performance')}`); await p.getByRole('button', { name: show, exact: true }).click(); const table = p.getByRole('table', { name: title }); await table.waitFor(); await p.getByText(up).filter({ visible: true }).first().waitFor(); assert.equal(await table.getByText('Kota Baru').count(), 1)
  assert.doesNotMatch(await p.locator('main').innerText(), /\b(sx|pf|pt)\.[a-z]+/); await table.scrollIntoViewIfNeeded(); await fits(p, `stores-${market}-${lang}-${width}`); if (shots) await table.screenshot({ path: `${shots}/stores-table-${market}-${lang}-${width}.png` })
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('section').filter({ has: table }).last().getByRole('button').last().click()]); const rows = readFileSync(await file.path(), 'utf8').trim().split('\r\n'); assert.equal(rows.length, 4); assert.match(rows[1], /Senopati/); assert.match(file.suggestedFilename(), /^rona-stores-(ID|MY)-/)
  assert.deepEqual(trouble, []); await c.close()
})
// Real example data here: a long word or a large amount only shows on the narrowest phone.
for (const [market, lang, fresh] of [['ID', '0', 'Tampilkan aroma baru'], ['MY', '1', 'Tunjukkan wangian baharu']]) test(`${market} ${lang} 320: the newer pages keep inside the narrowest phone`, async () => {
  const c = await browser.newContext({ viewport: { width: 320, height: 700 }, bypassCSP: true }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang); const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message))
  for (const [to, press] of [['/staff/prices?part=leaves'], ['/staff/transfers?part=uncounted'], ['/staff/discovery?part=bottles'], ['/staff/performance', fresh], ['/staff/profit'], ['/staff/partners?part=costs'], ['/staff/payments-ahead'], ['/staff/owed'], ['/staff/trade']]) {
    await p.goto(`${base}/__dev/login?as=owner&market=${market}&to=${encodeURIComponent(to)}`); await p.getByRole('heading', { level: 1 }).waitFor(); if (press) await p.getByRole('button', { name: press, exact: true }).click(); await p.waitForLoadState('networkidle')
    const wide = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(wide <= 320, `${to} is ${wide} px wide`)
  }
  assert.deepEqual(trouble, []); await c.close()
})
