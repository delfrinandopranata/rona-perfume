// A store writes down what customers asked for in vain, and sees how far its month is. On a phone and a laptop.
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
async function person(role, path, width, market = 'ID', lang = '2') {
  const c = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 800 }, bypassCSP: true }); await c.addInitScript(l => localStorage.setItem('rona.lang', l), lang)
  const p = await c.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => trouble.push(`${role}: ${e.message}`))
  await p.goto(`${base}/__dev/login?as=${role}&market=${market}&to=${encodeURIComponent(path)}`); await p.locator('main h1').waitFor(); return p
}
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path), button = (p, name) => p.getByRole('button', { name, exact: true }).first(), dialog = p => p.locator('dialog[open]')
const fits = async (p, name) => { assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + ' runs off the side'); await p.addScriptTag({ path: axe }); const bad = await p.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] })).violations.map(v => v.id + ' ' + v.nodes[0].html)); assert.deepEqual(bad, [], name); if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

test('a cashier notes what was asked for, takes it back, and the buyer reads it', async () => {
  const p = await person('cashier', '/staff/till', 390); await button(p, 'Count by note and coin').waitFor(); await p.getByLabel('Cash in the drawer').first().fill('0'); await button(p, 'Open the till').click(); await p.locator('#till-find').waitFor()
  const sku = (await api(p, 'catalogue?q=S01')).items.find(k => k.code === 'S01'), free = (await api(p, 'price?lines=' + encodeURIComponent(JSON.stringify([{ sku: sku.id, qty: 1 }])))).lines[0].free
  assert.ok(free < 90); const shift = (await api(p, 'till')).shift.id; await p.evaluate(([k, v]) => sessionStorage.setItem(k, v), ['rona.basket.' + shift, JSON.stringify([{ sku: sku.id, qty: free + 2, name: 'Pagi 30 ml' }])]); await p.reload()
  const note = button(p, 'Note that it was asked for'); await note.waitFor(); await fits(p, 'till-short'); await note.click(); await p.getByText('Noted: 2 × Pagi 30 ml asked for and not here.').waitFor(); assert.equal(await note.count(), 0, 'the basket keeps what is there'); await fits(p, 'till-noted')
  const b = await person('buyer', '/staff/transfers?part=reorder', 1280), asked = async () => (await api(b, 'reorder')).items.filter(x => x.sku === sku.id).reduce((a, x) => a + x.asked, 0); assert.equal(await asked(), 2); await b.getByRole('columnheader', { name: 'Asked for, not here' }).waitFor(); await fits(b, 'buying-list')
  await button(p, 'Take the note back').click(); await p.getByText('Noted: 2 ×').waitFor({ state: 'detached' }); assert.equal(await asked(), 0); await p.context().close(); await b.context().close()
})
test('a short line sends the customer to the store that has the rest', async () => {
  const send = (p, op, body) => p.evaluate(async ([op, body]) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Error(op + ' ' + JSON.stringify(j)); return j }, [op, body])
  const o = await person('owner', '/staff', 1280), places = (await api(o, 'organisation')).locations, of = n => places.find(l => l.name === n).id, depot = places.find(l => l.kind === 'warehouse').id; await send(o, 'location.source', { store: of('Seminyak'), warehouse: depot }); await o.context().close()
  const w = await person('warehouse', '/staff', 1280), sku = (await api(w, 'catalogue?q=S02')).items.find(k => k.code === 'S02'), lot = (await api(w, 'lots')).items.find(l => l.sku === sku.id && l.state === 'released').id
  for (const [from, to] of [[of('Senopati'), depot], [depot, of('Seminyak')]]) await send(w, 'transfer.receive', { id: (await send(w, 'transfer.send', { lot, from, to, qty: 4 })).id, received: 4 }); await w.context().close()
  for (const [lang, width, words] of [['0', 390, 'Sisanya ada di: Seminyak'], ['1', 390, 'Selebihnya ada di: Seminyak'], ['2', 1280, 'The rest is in stock at: Seminyak']]) {
    const p = await person('cashier', '/staff/till', width, 'ID', lang); if (!(await api(p, 'till')).shift) { const x = await api(p, 'till'); await send(p, 'shift.open', { till: x.tills[0].id, float: 0 }) }
    const shift = (await api(p, 'till')).shift.id, free = (await api(p, 'price?lines=' + encodeURIComponent(JSON.stringify([{ sku: sku.id, qty: 1 }])))).lines[0].free
    await p.evaluate(([k, v]) => sessionStorage.setItem(k, v), ['rona.basket.' + shift, JSON.stringify([{ sku: sku.id, qty: free + 3, name: 'Sela 30 ml' }])]); await p.reload(); await p.getByText(words, { exact: true }).waitFor(); await fits(p, `till-near-${lang}-${width}`)
    if (lang === '2') { for (let i = 0; i < 3; i++) await p.getByRole('button', { name: 'One less Sela 30 ml' }).click(); await p.getByText(words).waitFor({ state: 'detached' }) } await p.context().close()
  }
})
test('the buying page names the store to fill up, and one press opens its shipment', async () => {
  const send = (p, op, body) => p.evaluate(async ([op, body]) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Error(op + ' ' + JSON.stringify(j)); return j }, [op, body])
  const o = await person('owner', '/staff', 1280), places = (await api(o, 'organisation')).locations, of = n => places.find(l => l.name === n).id, depot = places.find(l => l.kind === 'warehouse').id; await send(o, 'location.source', { store: of('Senopati'), warehouse: depot }); await o.context().close()
  const c = await person('cashier', '/staff', 1280), k = (await api(c, 'catalogue?q=S02')).items.find(k => k.code === 'S02').id, now = await api(c, 'till'), shift = now.shift?.id ?? (await send(c, 'shift.open', { till: now.tills[0].id, float: 0 })).id, lines = [{ sku: k, qty: 4 }], q = await api(c, 'price?lines=' + encodeURIComponent(JSON.stringify(lines)))
  await send(c, 'pos.sale', { shift, lines, expect: q.total, tenders: [{ kind: 'cash', amount: q.total }] }); await c.context().close()
  const w = await person('warehouse', '/staff', 1280), row = (await api(w, 'reorder')).items.find(r => r.location === of('Senopati') && r.sku === k); assert.ok(row.demand >= 4 && row.free > 3); const lot = (await api(w, 'lots?n=1000')).items.find(l => l.sku === row.sku && l.state === 'released').id
  await send(w, 'transfer.receive', { id: (await send(w, 'transfer.send', { lot, from: of('Senopati'), to: depot, qty: row.free })).id, received: row.free }); const way = (await api(w, 'reorder')).send.find(r => r.to === of('Senopati')); assert.ok(way.units > 0); await w.context().close()
  for (const [lang, width, title, go] of [['0', 390, 'Kirim dari gudang dulu', 'Isi stok toko'], ['1', 390, 'Hantar dari gudang dahulu', 'Isi stok kedai'], ['2', 1280, 'Send from the warehouse first', 'Fill up a store']]) {
    const p = await person('warehouse', '/staff/transfers?part=reorder', width, 'ID', lang), part = p.locator('section', { has: p.getByRole('heading', { name: title, exact: true }) }); await part.getByText('Senopati').first().waitFor(); await fits(p, `fill-list-${lang}-${width}`)
    await part.getByRole('button', { name: go }).first().click(); await dialog(p).locator('li input').first().waitFor(); assert.equal(await dialog(p).locator('li input').evaluateAll(l => l.reduce((a, i) => a + Number(i.value), 0)), way.units); await fits(p, `fill-form-${lang}-${width}`)
    if (lang === '2') { await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); await part.waitFor({ state: 'detached' }) } await p.context().close()
  }
})
for (const [market, lang, width] of [['ID', '0', 390], ['MY', '1', 390], ['MY', '2', 1280]]) test(`${market} ${lang} ${width}: a target is set, followed and taken away`, async () => {
  const p = await person('owner', '/staff/performance', width, market, lang), names = [['Tetapkan target', 'Perlu'], ['Tetapkan sasaran', 'Perlu'], ['Set target', 'Needs']][lang], none = [/^Belum ada target\./, /^Belum ada sasaran\./, /^No target yet\./][lang]
  await p.getByText(none).first().waitFor(); const before = await p.getByText(none).count()
  await button(p, names[0]).click(); await dialog(p).locator('input[inputmode]').fill(market === 'ID' ? '900000000' : '900000'); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); await p.getByText(new RegExp('^' + names[1])).first().waitFor(); assert.equal(await p.getByText(none).count(), before - 1); await fits(p, `target-${market}-${lang}-${width}`)
  await button(p, names[0]).click(); await dialog(p).locator('input[inputmode]').fill('0'); await dialog(p).locator('button[type=submit]').click(); await dialog(p).waitFor({ state: 'detached' }); await p.getByText(new RegExp('^' + names[1])).first().waitFor({ state: 'detached' }); assert.equal(await p.getByText(none).count(), before); await p.context().close()
})
for (const [market, lang, width, show, top] of [['ID', '0', 390, 'Tampilkan jam ramai', 'Paling ramai: '], ['MY', '1', 390, 'Tunjukkan waktu sibuk', 'Paling sibuk: '], ['ID', '2', 1280, 'Show busy hours', 'Busiest: ']]) test(`${market} ${lang} ${width}: the busy hours of a store`, async () => {
  const p = await person('owner', '/staff/performance', width, market, lang), hours = []; for (let day = 0; day < 7; day++) for (let hour = 10; hour < 22; hour++) { const n = Math.max(0, Math.round((day > 4 ? 40 : 14) - Math.abs(hour - (day > 4 ? 15 : 18)) * 5)); if (n) hours.push({ day, hour, n }) }
  // The seed has too few receipts for a picture, so the answer is made up. What the server says is tested in busy.test.ts.
  const asked = []; await p.route('**/api/v1/staff/busy?*', async q => { asked.push(q.request().url()); const r = await q.fetch(), j = await r.json(); assert.ok(j.items.length); j.items[0].hours = hours; await q.fulfill({ response: r, json: j }) })
  assert.equal(asked.length, 0); await button(p, show).click(); await p.getByText(top).waitFor(); assert.equal(asked.length, 1, 'read once, when asked for'); const grid = p.getByRole('table').filter({ has: p.locator('caption', { hasText: '–' }) }).first(); assert.equal(await grid.locator('tbody tr').count(), 12); assert.equal(await grid.getByRole('columnheader').count(), 8)
  await grid.scrollIntoViewIfNeeded(); await fits(p, `busy-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, show, share] of [['ID', '0', 390, 'Tampilkan pasangan', '80% pesanan dengan'], ['MY', '1', 390, 'Tunjukkan pasangan', '80% pesanan dengan'], ['ID', '2', 1280, 'Show pairs', '80% of orders with']]) test(`${market} ${lang} ${width}: scents bought together`, async () => {
  const p = await person('owner', '/staff/performance', width, market, lang), one = (id, name, field, orders) => ({ id, name, field, orders })
  // The answer is made up, as the seed has no such orders. What the server says is tested in pairs.test.ts.
  await p.route('**/api/v1/staff/pairs?*', q => q.fulfill({ json: { from: '2026-12-01', to: '2026-12-29', orders: 84, several: 19, items: [{ a: one('a', 'Hujan Pertama', 'woody', 10), b: one('b', 'Kopi Senja', 'amber', 31), n: 8 }, { a: one('c', 'Melati Malam di Tepi Pantai Selatan', 'floral', 12), b: one('b', 'Kopi Senja', 'amber', 31), n: 3 }] } }))
  await button(p, show).click(); await p.getByText(share).waitFor(); await p.getByText(share).scrollIntoViewIfNeeded(); await fits(p, `pairs-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, show, says] of [['ID', '0', 390, 'Tampilkan pengembalian', '9 dari 412 unit kembali (2,2%).'], ['MY', '1', 390, 'Tunjukkan pulangan', '9 daripada 412 unit dipulangkan (2.2%).'], ['ID', '2', 1280, 'Show returns', '9 of 412 units came back (2.2%).']]) test(`${market} ${lang} ${width}: products brought back`, async () => {
  const p = await person('owner', '/staff/performance', width, market, lang), row = (id, name, field, units, back, opened) => ({ id, name, field, kind: 'bottle', volume_ul: 30000, units, back, opened })
  // The answer is made up, as the seed has no returns. What the server says is tested in broughtback.test.ts.
  await p.route('**/api/v1/staff/broughtback?*', q => q.fulfill({ json: { from: '2026-12-01', to: '2026-12-29', units: 412, back: 9, items: [row('a', 'Hujan Pertama', 'woody', 48, 6, 5), row('b', 'Melati Malam di Tepi Pantai Selatan', 'floral', 120, 3, 0)] } }))
  await button(p, show).click(); await p.getByText(says).waitFor(); await p.getByText(says).scrollIntoViewIfNeeded(); await fits(p, `back-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, title, last, supply] of [['ID', '0', 390, 'Yang akan datang', 'Hari terakhir dijual', 'Barang dan tagihan 3'], ['MY', '1', 390, 'Akan datang', 'Hari terakhir dijual', 'Barang dan bil 3'], ['ID', '2', 1280, 'Coming up', 'Last day on sale', 'Goods and bills 3']]) test(`${market} ${lang} ${width}: the next weeks day by day`, async () => {
  const p = await person('owner', '/staff/ahead', width, market, lang), asked = []; await p.getByRole('heading', { level: 1, name: title }).waitFor()
  // The answer is made up, so that each sort of entry shows. What the server says is tested in ahead.test.ts.
  await p.route('**/api/v1/staff/ahead?*', q => { asked.push(q.request().url()); return q.fulfill({ json: { from: '2026-12-29', to: '2027-02-23', currency: market === 'ID' ? 'IDR' : 'MYR', items: [
    { day: '2026-12-29', of: 'po', what: 'arrives', id: 'po1', name: 'PO-0012', supplier: 'PT Wewangian Nusantara Sejahtera Abadi', units: 240 }, { day: '2026-12-30', of: 'price', what: 'starts', id: 'a', name: 'Melati Malam di Tepi Pantai Selatan', kind: 'bottle', volume_ul: 30000, amount: 42900000, location: '*', channel: '*', n: 14 },
    { day: '2026-12-30', of: 'doc', what: 'starts', kind: 'promotion', id: 'd1', name: '', type: 'percent', value: 1500 }, { day: '2027-01-02', of: 'price', what: 'ends', id: 'b', name: 'Kopi Senja', kind: 'bottle', volume_ul: 50000, amount: 42900000, location: '*', channel: 'web', n: 1 },
    { day: '2027-01-05', of: 'doc', what: 'out', kind: 'article', id: 'd2', name: ['Cara menyimpan parfum di iklim tropis', 'Cara menyimpan minyak wangi di iklim tropika', 'How to keep perfume in a tropical climate'] }, { day: '2027-01-08', of: 'lot', what: 'lastsale', id: 'l1', name: 'Hujan Pertama', kind: 'bottle', volume_ul: 30000, code: 'HP-2024-118', units: 31 },
    { day: '2027-01-08', of: 'bill', what: 'pay', id: 'b1', name: 'INV/2026/12/00418', supplier: 'PT Wewangian Nusantara', amount: 1284000000 }, { day: '2027-01-20', of: 'doc', what: 'cutoff', kind: 'season', id: 'd3', name: 'Imlek' }, { day: '2027-01-31', of: 'doc', what: 'ends', kind: 'supplier', id: 'd4', name: 'PT Wewangian Nusantara' }] } }) })
  await p.getByText('8', { exact: false }).first().waitFor(); await p.locator('input[name=ahead-days]').nth(1).check({ force: true }); await p.getByText(last, { exact: true }).waitFor(); assert.match(asked.at(-1), /days=56/); await p.getByRole('link', { name: '15%', exact: true }).waitFor(); assert.equal(await p.locator('main section ul > li').count(), 9)
  await fits(p, `ahead-${market}-${lang}-${width}`); await p.getByText(supply, { exact: true }).click(); await p.waitForTimeout(100); assert.equal(await p.locator('main section ul > li').count(), 3); await p.context().close()
})
for (const [market, lang, width, print] of [['ID', '0', 390, 'Cetak kartu'], ['MY', '1', 390, 'Cetak kad'], ['ID', '2', 1280, 'Print cards']]) test(`${market} ${lang} ${width}: shelf cards print alone, eight to a sheet`, async () => {
  const p = await person('cashier', '/staff/shelf-cards', width, market, lang), all = p.locator('.shelf-card'); await all.first().waitFor(); const n = await all.count(); assert.ok(n > 1); await button(p, `${print} (${n})`).waitFor()
  assert.ok(await all.locator('svg').count() > 0); await fits(p, `shelf-${market}-${lang}-${width}`)
  await p.locator('main li input[type=checkbox]').first().uncheck(); await button(p, `${print} (${n - 1})`).waitFor(); await p.emulateMedia({ media: 'print' }); assert.equal(await p.locator('.shelf-card:visible').count(), n - 1)
  assert.equal(await p.locator('nav:visible, button:visible, header:visible, h1:visible, select:visible, input:visible').count(), 0, 'only the cards print')
  // Eight cards fill one sheet, the ninth starts another, and none spills over.
  for (const [cards, sheets] of [[8, 1], [9, 2]]) {
  await p.evaluate(cards => { const l = document.querySelector('.shelf-card').closest('ul'), one = [...l.children].find(x => !x.className.includes('no-print')); l.replaceChildren(...Array.from({ length: cards }, () => one.cloneNode(true))) }, cards)
  await p.setViewportSize({ width: 718, height: 1000 }); assert.equal(await p.evaluate(() => [...document.querySelectorAll('.shelf-card')].filter(e => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).length), 0)
  const pdf = await p.pdf({ preferCSSPageSize: true, ...(shots ? { path: `${shots}/shelf-${market}-${cards}.pdf` } : {}), printBackground: true }); assert.equal(pdf.toString('latin1').match(/\/Type \/Page\b/g).length, sheets, `${cards} cards`) }
  await p.context().close()
})
for (const [market, lang, width, only, print] of [['ID', '0', 390, 'Pilih yang harganya berubah', 'Cetak kartu (1)'], ['MY', '1', 390, 'Pilih yang harganya berubah', 'Cetak kad (1)'], ['ID', '2', 1280, 'Choose changed prices', 'Print cards (1)']]) test(`${market} ${lang} ${width}: shelf cards for a day to come, only the new prices`, async () => {
  // One price is changed in the answer, as the seed has none to come. What the server says is tested in shelf-cards.test.ts.
  const p = await person('manager', '/staff/shelf-cards', width, market, lang), asked = []; await p.locator('.shelf-card').first().waitFor()
  await p.route('**/api/v1/staff/shelf?*', async q => { const day = new URL(q.request().url()).searchParams.get('day'), r = await q.fetch(), x = await r.json(); if (day) { asked.push(day); x.items[0].sizes[0].changed = true } await q.fulfill({ response: r, json: x }) })
  assert.equal(await button(p, only).count(), 0); const day = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10); await p.locator('input[type=date]').fill(day); await button(p, only).click(); assert.equal(asked.at(-1), day); await button(p, print).waitFor(); assert.equal(await p.locator('.shelf-card').count(), 1)
  await fits(p, `shelfday-${market}-${lang}-${width}`); await p.context().close(); const c = await person('cashier', '/staff/shelf-cards', width, market, lang); await c.locator('.shelf-card').first().waitFor(); assert.equal(await c.locator('input[type=date]').count(), 0); await c.context().close()
})
for (const [market, lang, width, title, even, supplier] of [['ID', '0', 390, 'Nilai stok', 'Sama dengan akun stok di buku.', 'Milik pemasok'], ['MY', '1', 390, 'Nilai stok', 'Sama dengan akaun stok dalam buku.', 'Milik pembekal'], ['ID', '2', 1280, 'Stock value', 'The same as the stock account in the books.', 'Owned by the supplier']]) test(`${market} ${lang} ${width}: what the stock is worth`, async () => {
  const p = await person('finance', '/staff/stock-value', width, market, lang); await p.getByRole('heading', { level: 1, name: title }).waitFor(); await p.getByText(even).waitFor(); assert.ok(await p.getByRole('table').count() >= 3)
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('main button').filter({ hasText: /CSV|Unduh|Muat|Download/i }).first().click()]); assert.match(file.suggestedFilename(), /^rona-stock-(ID|MY)-20\d\d-\d\d-\d\d\.csv$/)
  // The file holds whole ringgit and rupiah, never sen, and adds up to the total on the page.
  const { total, currency } = await api(p, 'worth'), rows = readFileSync(await file.path(), 'utf8').replace(/^\uFEFF/, '').trim().split('\r\n').map(l => l.slice(1, -1).split('","')); assert.equal(rows[0].length, 11); assert.equal(Math.round(rows.slice(1).reduce((a, r) => a + Number(r[9]), 0) * (currency === 'MYR' ? 100 : 1)), total); assert.ok(rows.flat().every(x => !/^[a-z]+\.[a-z_]+$/.test(x)))
  await fits(p, `worth-${market}-${lang}-${width}`)
  // The example shop holds no goods of a supplier and its books agree, so this answer adds both.
  await p.route('**/api/v1/staff/worth*', async r => { const a = await r.fetch(), x = await a.json(); await r.fulfill({ response: a, json: { ...x, books: x.total + 12300, held: 45600, old: 78900, uninspected: 32100, theirs: { units: 4, value: 65400 }, lots: [{ ...x.lots[0], id: 'lt_theirs', code: 'THEIRS-1', ownership: 'consignment' }, ...x.lots] } }) })
  await p.reload(); await p.locator('main').getByText(supplier, { exact: true }).filter({ visible: true }).first().waitFor(); assert.equal(await p.getByText(even).count(), 0); assert.equal(await p.locator('main a[href="/staff/books"]').count(), 1)
  await fits(p, `worth-off-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, title, empty] of [['ID', '0', 390, 'Tidak bergerak', 'Semua barang terjual dalam waktu ini, atau baru datang.'], ['MY', '1', 390, 'Tidak bergerak', 'Semua barang terjual dalam tempoh ini, atau baru tiba.'], ['ID', '2', 1280, 'Standing still', 'Everything sold in this time, or arrived only recently.']]) test(`${market} ${lang} ${width}: goods that stand still`, async () => {
  const p = await person('manager', '/staff/transfers?part=standing', width, market, lang); await p.getByText(empty).waitFor()
  // The example shop is new, so nothing stands still yet. Real products and stores fill a made-up answer.
  const rows = (await api(p, 'reorder')).items.filter(r => r.free), here = rows[0], depot = (await api(p, 'organisation')).locations.find(l => l.kind === 'warehouse')
  await p.route('**/api/v1/staff/organisation*', async r => { const a = await r.fetch(), x = await a.json(); await r.fulfill({ response: a, json: { ...x, locations: [...x.locations, { ...depot, id: 'lc_far', name: 'Far store', kind: 'store', sources: depot.id }] } }) })
  await p.route('**/api/v1/staff/standing*', r => r.fulfill({ json: { days: 90, over: 4, items: rows.slice(0, 6).map((r, i) => ({ ...r, units: r.free, came: Date.now() - 120 * 864e5, expiry: Date.now() + 200 * 864e5, sold: i ? Date.now() - 95 * 864e5 : null, better: r.location === here.location && i < 2 ? { location: 'lc_far', store: 'Far store', units: 9 } : null })) } })); await p.reload()
  const asked = p.waitForRequest(r => /standing\?.*days=90/.test(r.url())); await p.locator('main select').selectOption('90'); await asked; await p.getByRole('table', { name: title }).waitFor(); await fits(p, `standing-${market}-${lang}-${width}`)
  const go = p.getByRole('table', { name: title }).getByRole('button').first(); assert.ok((await go.innerText()).endsWith(depot.name)); await go.click(); await dialog(p).locator('li').first().waitFor(); assert.equal(await dialog(p).locator('li').count(), 1, 'only the product of the row'); assert.ok((await dialog(p).locator('li').innerText()).includes(here.name))
  await fits(p, `standing-send-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, show, says, places] of [['ID', '0', 390, 'Tampilkan cara bayar', 'Dibayar di marketplace', 'Cara bayar per toko'], ['MY', '1', 390, 'Tunjukkan cara bayaran', 'Dibayar di marketplace', 'Cara bayaran setiap kedai'], ['ID', '2', 1280, 'Show payment methods', 'Paid at the marketplace', 'Payment methods by store']]) test(`${market} ${lang} ${width}: how customers pay`, async () => {
  const p = await person('owner', '/staff/performance', width, market, lang), one = (id, orders, amount, back) => ({ id, orders, amount, back }), of = { cash: 41250000, qris: 128400000, transfer: 9900000, external: 77300000 }
  // The answer is made up, so that every method shows. What the server says is tested in paidby.test.ts.
  await p.route('**/api/v1/staff/paidby?*', q => q.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', from: '2026-12-01', to: '2026-12-29', amount: 256850000, kinds: [one('qris', 214, 128400000, 1290000), one('external', 131, 77300000, 0), one('cash', 88, 41250000, 0), one('transfer', 12, 9900000, 0)], places: [{ id: 'a', name: 'Senopati', amount: 200000000, of }, { id: 'b', name: 'Seminyak', amount: 56850000, of: { cash: 1000, qris: 56849000 } }] } }))
  await button(p, show).click(); await p.getByText(says, { exact: true }).filter({ visible: true }).first().waitFor(); await p.getByRole('table', { name: places }).waitFor(); await p.getByRole('table', { name: places }).scrollIntoViewIfNeeded(); await fits(p, `paidby-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, title, late, none] of [['ID', '0', 390, 'Ketepatan', '120 unit, rata-rata 9 hari', 'Tidak ada hari janji'], ['MY', '1', 390, 'Ketepatan', '120 unit, purata 9 hari', 'Tiada hari dijanjikan'], ['ID', '2', 1280, 'Punctuality', '120 units, 9 days on average', 'No promised days']]) test(`${market} ${lang} ${width}: how suppliers deliver`, async () => {
  // The answer is made up, as the seed has no promised days. What the server says is tested in delivery.test.ts.
  const p = await person('buyer', '/staff/partners', width, market, lang), one = x => ({ promised: 0, ontime: 0, late: 0, missing: 0, came: 0, damaged: 0, undated: 0, orders: 1, days: 0, ...x })
  await p.route('**/api/v1/staff/delivery*', q => q.fulfill({ json: { from: '2025-12-29', to: '2026-12-29', items: [one({ id: 'a', name: 'PT Wewangian Nusantara Sejahtera Abadi', promised: 480, ontime: 300, late: 120, missing: 60, came: 420, damaged: 7, orders: 6, days: 9 }), one({ id: 'b', name: 'Atelier Example', came: 90, undated: 90 })] } }))
  await p.getByRole('link', { name: title, exact: true }).click(); const table = p.getByRole('table', { name: title }); await table.waitFor(); await table.getByText(late, { exact: true }).waitFor(); await table.getByText(none, { exact: true }).waitFor(); await fits(p, `delivery-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, title, cause, now] of [['ID', '0', 390, 'Kehilangan', 'Kedaluwarsa', 'Hilang sekarang'], ['MY', '1', 390, 'Kehilangan', 'Tamat tempoh', 'Hilang sekarang'], ['ID', '2', 1280, 'Losses', 'Expired', 'Missing now']]) test(`${market} ${lang} ${width}: goods that were lost`, async () => {
  // The answer is made up, so that every cause stands on the page. What the server says is tested in losses.test.ts.
  const p = await person('finance', '/staff/transfers', width, market, lang), big = market === 'ID' ? 1e6 : 1e4, one = (id, cause, qty, x = {}) => ({ id, lot: 'lt_' + id, lot_code: 'RN-' + id, name: 'Senja di Atas Kota', kind: 'bottle', volume_ul: 50000, field: 'amber', ownership: 'own', location: 'a', store: 'Senopati', at: Date.parse('2026-12-20'), reason: 'Botol jatuh saat rak dibersihkan', cause, qty, value: qty * big, ...x })
  await p.route('**/api/v1/staff/losses*', q => q.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', days: 30, more: false, over: 12, causes: ['damaged', 'expired', 'missing', 'parcel', 'back', 'recall', 'other'].map((id, i) => ({ id, units: 9 - i, value: (9 - i) * big })), places: [{ id: 'a', name: 'Senopati', units: 30, value: 30 * big }, { id: 'b', name: 'Gudang Cikarang Barat', units: 12, value: 12 * big }], items: [one(1, 'damaged', 2), one(2, 'expired', 8), one(3, 'parcel', 1, { reason: '' }), one(4, 'other', 1, { ownership: 'consignment', value: 0 })], missing: [one(5, '', 3)] } }))
  await p.getByRole('link', { name: title, exact: true }).click(); await p.getByRole('heading', { name: now, exact: true }).waitFor(); await p.getByText(cause, { exact: true }).first().waitFor(); await fits(p, `losses-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, show, says, places] of [['ID', '0', 390, 'Tampilkan potongan', 'Potongan di kasir', 'Potongan per toko'], ['MY', '1', 390, 'Tunjukkan potongan', 'Potongan di kaunter', 'Potongan setiap kedai'], ['ID', '2', 1280, 'Show discounts', 'Discount at the till', 'Discounts by store']]) test(`${market} ${lang} ${width}: discounts given`, async () => {
  // The answer is made up, so that every kind shows. What the server says is tested in discounts.test.ts.
  const p = await person('owner', '/staff/performance', width, market, lang), one = (id, amount, x = {}) => ({ id, funded_by: 'seller', orders: 41, amount, sales: amount * 9, ...x })
  await p.route('**/api/v1/staff/discounts?*', q => q.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', from: '2026-12-01', to: '2026-12-29', amount: 23950000, full: 281000000, orders: 433, cut: 118, items: [one('a', 14100000, { code: 'AKHIRTAHUN2026', type: 'percent', value: 1000, starts: '2026-12-10', expires: '2026-12-31' }), one('b', 5200000, { code: '', type: 'amount', value: 5000000, starts: '2026-11-01', expires: '2027-01-31', funded_by: 'partner' }), one('counter', 3150000), one('credit', 1500000)], places: [{ id: 'x', name: 'Senopati', amount: 19000000, full: 200000000, orders: 300, cut: 90 }, { id: 'y', name: 'Seminyak Beach Walk', amount: 4950000, full: 81000000, orders: 133, cut: 28 }] } }))
  await button(p, show).click(); await p.getByText(says, { exact: true }).filter({ visible: true }).first().waitFor(); await p.getByRole('table', { name: places }).waitFor(); await p.getByRole('table', { name: places }).scrollIntoViewIfNeeded(); await fits(p, `discounts-${market}-${lang}-${width}`); await p.context().close()
})
for (const [market, lang, width, title, past] of [['ID', '0', 390, 'Sulit habis', 'Sudah lewat'], ['MY', '1', 390, 'Sukar habis', 'Sudah lepas'], ['ID', '2', 1280, 'Will not sell in time', 'Already past']]) test(`${market} ${lang} ${width}: lots that will not sell in time`, async () => {
  // The answer is made up, as the seed has no old stock. What the server says is tested in outlast.test.ts.
  const p = await person('buyer', '/staff/transfers', width, market, lang), big = market === 'ID' ? 1e6 : 1e4, day = 86400000, one = (id, units, left, until, month, x = {}) => ({ lot: 'lt_' + id, lot_code: 'RN-' + id, sku: 's' + id, name: 'Senja di Atas Kota', kind: 'bottle', volume_ul: 50000, field: 'amber', ownership: 'own', expiry: Date.now() + (until + 30) * day, until: Date.now() + until * day, units, left, month, value: left * big, places: [{ name: 'Senopati', units: units - 1 }, { name: 'Gudang Cikarang Barat', units: 1 }], ...x })
  await p.route('**/api/v1/staff/outlast*', q => q.fulfill({ json: { currency: market === 'ID' ? 'IDR' : 'MYR', units: 71, value: 71 * big, over: 0, items: [one(1, 6, 6, -4, 2), one(2, 40, 25, 60, 8), one(3, 90, 40, 200, 0, { ownership: 'consignment', value: 0 })] } }))
  await p.getByRole('link', { name: title, exact: true }).click(); await p.getByText(past, { exact: true }).waitFor(); await fits(p, `outlast-${market}-${lang}-${width}`); await p.context().close()
})
test('no script error', () => assert.deepEqual(trouble, []))
