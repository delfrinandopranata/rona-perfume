// An opened promotion shows finance what it leaves of each price, with the example shop's own prices. On the narrowest phone, a phone and a laptop.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), axe = require.resolve('axe-core/axe.min.js'), shots = process.env.SHOTS
let base = process.env.BASE_URL, browser, server
before(async () => {
  if (!process.env.BASE_URL) { server = await serve(); base = server.base }
  let chromium; try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  browser = await chromium.launch()
})
after(async () => { await browser?.close(); server?.stop() })
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)
const send = (p, op, body) => p.evaluate(async ([op, body]) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), x = await r.json(); if (!r.ok) throw new Error(op + ' ' + JSON.stringify(x)); return x }, [op, body])

for (const [market, lang, width, title, bad, fine] of [['ID', '0', 320, 'Sisa dengan promosi ini', 'Harga yang tidak menyisakan apa-apa karena promosi ini', 'masih menyisakan uang'], ['MY', '1', 320, 'Baki dengan promosi ini', 'Harga yang tidak meninggalkan apa-apa kerana promosi ini', 'masih meninggalkan baki'], ['ID', '0', 390, 'Sisa dengan promosi ini', 'Harga yang tidak menyisakan apa-apa karena promosi ini', 'masih menyisakan uang'], ['MY', '2', 1280, 'What this promotion leaves', 'Prices that leave nothing because of this promotion', 'still leaves something']]) test(`${market} ${lang} ${width}: finance sees what a promotion leaves before approving it`, async () => {
  const trouble = [], open = async (who, w = width) => { const c = await browser.newContext({ viewport: { width: w, height: w < 500 ? 844 : 900 }, bypassCSP: true, deviceScaleFactor: 2 }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang); const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(e.message)); await p.goto(`${base}/__dev/login?as=${who}&market=${market}&to=${encodeURIComponent('/staff/prices?part=promotion')}`); await p.getByRole('heading', { level: 1 }).waitFor(); return p }
  const ads = await open('marketing'), save = async more => { const d = await send(ads, 'doc.save', { kind: 'promotion', data: { type: 'percent', value: 9000, min_basket: 0, priority: 1, stackable: true, skus: [], exclude: [], channels: ['*'], funded_by: 'partner', starts: day(-1), expires: day(20), ...more } }); await send(ads, 'doc.move', { id: d.id, rev: 1, to: 'review', reason: 'Ready' }); return d.id }
  const heavy = `${market}${lang}${width}A`, light = `${market}${lang}${width}B`, first = await save({ code: heavy }), second = await save({ code: light, value: 500 })
  const money = await open('finance'), look = async code => { await money.goto(base + '/staff/prices?part=promotion'); await money.getByText(code).filter({ visible: true }).first().click(); const d = money.locator('dialog[open]'); await d.getByRole('heading', { name: title }).waitFor(); await d.getByRole('table', { name: title }).waitFor(); return d }
  const d = await look(heavy); await d.getByText(bad).waitFor(); const text = await d.innerText(); assert.doesNotMatch(text, /\b(pv|lv)\.[a-z]+/)
  assert.ok(await money.evaluate(() => { const d = document.querySelector('dialog[open]'); return document.documentElement.scrollWidth <= innerWidth && d.scrollWidth <= d.clientWidth }), 'runs off the side')
  await money.addScriptTag({ path: axe }); assert.deepEqual(await money.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].html)), [])
  if (shots) { await d.getByRole('heading', { name: title }).evaluate(e => e.scrollIntoView()); await money.screenshot({ path: `${shots}/promo-${market}-${lang}-${width}.png` }) }
  // The approval stands under the figures, and a light promotion passes.
  assert.ok(await d.getByRole('button').count() >= 2); await (await look(light)).getByText(fine).waitFor()
  // Marketing wrote it, and sees no cost.
  await ads.reload(); await ads.getByText(heavy).filter({ visible: true }).first().click(); await ads.locator('dialog[open]').getByText(heavy).first().waitFor(); assert.equal(await ads.getByText(title).count(), 0)
  for (const id of [first, second]) await send(ads, 'doc.move', { id, rev: 1, to: 'draft', reason: 'Example' }).catch(() => {})
  assert.deepEqual(trouble, []); await ads.context().close(); await money.context().close()
})
