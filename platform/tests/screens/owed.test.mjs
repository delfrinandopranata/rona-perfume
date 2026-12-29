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
  await fits(p, `owed-${market}-${lang}-${width}`); assert.deepEqual(trouble, []); await c.close()
})
