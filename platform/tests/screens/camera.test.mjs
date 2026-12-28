// Camera scanning with a simulated camera, a handheld scanner, the count sheet and the printed receipt: `npm run test:screens`.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { bars, readPicture } from '../../web/src/staff/store/barcode.ts'
import { gtinCheckDigit } from '../../web/src/staff/store/scan.ts'
import { serve } from '../server.ts'

const require = createRequire(import.meta.url), dir = mkdtempSync(join(tmpdir(), 'rona-cam-')), trouble = []
let base = process.env.BASE_URL, chromium, plain, camera, server, codes = {}, my = {}, sale = ''
const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'], R = L.map(x => x.replace(/./g, c => String(1 - c))), G = R.map(x => [...x].reverse().join('')), P = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL']
const ean = c => '101' + [...c.slice(1, 7)].map((d, i) => (P[c[0]][i] === 'L' ? L : G)[d]).join('') + '01010' + [...c.slice(7)].map(d => R[d]).join('') + '101'
/** A Y4M film: each scene is a barcode held in front of the camera, or an empty counter, for two seconds. */
function film(path, scenes) {
  const w = 640, h = 480, grey = Buffer.alloc(w * h / 2, 128), out = [Buffer.from(`YUV4MPEG2 W${w} H${h} F5:1 Ip A1:1 C420\n`)]
  for (const code of scenes) for (let f = 0; f < 10; f++) {
    const y = Buffer.alloc(w * h, 200); if (code) { const bits = /^\d{13}$/.test(code) ? ean(code) : bars(code).map((n, i) => (i % 2 ? '0' : '1').repeat(n)).join(''), m = bits.length > 120 ? 3 : 4, x0 = (w - bits.length * m) >> 1; for (let r = 90; r < 390; r++) for (let x = 0; x < bits.length * m; x++) if (bits[x / m | 0] === '1') y[r * w + x0 + x + ((r - 240) / 12 | 0)] = 40 }
    out.push(Buffer.from('FRAME\n'), y, grey)
  }
  writeFileSync(path, Buffer.concat(out))
}
async function person(browser, who, path, market = 'ID', width = 1280, extra = {}) {
  const c = await browser.newContext({ viewport: { width, height: 900 }, timezoneId: 'Asia/Jakarta', ...extra }); await c.addInitScript(() => { localStorage.setItem('rona.lang', '2'); window.print = () => {} })
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => trouble.push(`${who}: ${e.message}`)); p.on('console', m => m.type() === 'error' && /Content Security|React|Warning/.test(m.text()) && trouble.push(`${who}: ${m.text()}`))
  await p.goto(`${base}/__dev/login?as=${who}&market=${market}`); await p.goto(base + path); return p
}
const button = (p, name) => p.getByRole('button', { name, exact: true }), dialog = p => p.locator('dialog[open]'), see = (p, text) => p.getByText(text).first().waitFor()
const api = (p, path) => p.evaluate(async x => (await fetch('/api/v1/staff/' + x)).json(), path)
const post = (p, op, body) => p.evaluate(async ([op, body]) => { const r = await fetch('/api/v1/staff/do/' + op, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1', 'idempotency-key': crypto.randomUUID() }, body: JSON.stringify(body) }); if (!r.ok) throw Error(op + ' ' + await r.text()) }, [op, body])
/** A handheld scanner: keys a few milliseconds apart, then Enter, with nothing focused. */
const beam = async (p, code) => { await p.evaluate(() => document.activeElement?.blur?.()); await p.keyboard.type(code, { delay: 2 }); await p.keyboard.press('Enter') }
before(async () => {
  if (!process.env.BASE_URL) {
    server = await serve(); base = server.base
  }
  try { ({ chromium } = require('playwright')) } catch { ({ chromium } = require('playwright-core')) }
  plain = await chromium.launch()
  const good = '899000001234', valid = good + gtinCheckDigit(good)
  for (const [market, into] of [['ID', codes], ['MY', my]]) { const b = await person(plain, 'buyer', '/staff', market); for (const k of (await api(b, 'catalogue')).items.filter(k => ['S01', 'S02'].includes(k.code))) into[k.code] = (await api(b, 'sku?id=' + k.id)).aliases.find(a => a.kind === 'barcode').value; if (market === 'ID') { await post(b, 'alias.add', { kind: 'barcode', value: valid, target: (await api(b, 'catalogue')).items.find(k => k.code === 'S02').id }); codes.S02 = valid } }
  film(join(dir, 'cam.y4m'), [codes.S01, null, codes.S02, null])
  camera = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + join(dir, 'cam.y4m')] })
})
after(async () => { await camera?.close(); await plain?.close(); server?.stop(); rmSync(dir, { recursive: true, force: true }) })

test('R053 a cashier scans two products with the camera and each showing counts once', async () => {
  const p = await person(camera, 'cashier', '/staff/till', 'ID', 390, { permissions: ['camera'] })
  await p.getByLabel('Cash in the drawer').first().fill('500000'); await button(p, 'Open the till').click(); await see(p, 'Scan the first product.')
  await button(p, 'Scan with the camera').click(); const d = dialog(p), first = await d.getByText(/added$/).first().innerText(); assert.match(first, /Pagi|Sela/)
    const line = n => p.locator('main li').filter({ hasText: n }).filter({ has: p.locator('.text-lg') }); await line('Pagi 30 ml').waitFor({ state: 'attached' }); await line('Sela').first().waitFor({ state: 'attached' })
  await button(d, 'Done scanning').click(); assert.ok(!(await p.locator('video').count()))
  const total = (await Promise.all(['Pagi 30 ml', 'Sela'].map(async n => +(await line(n).first().locator('.tabular-nums.text-lg').innerText())))).reduce((a, b) => a + b, 0); assert.ok(total >= 2 && total <= 4, `each showing counts once, got ${total}`)
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
})
test('R053 a handheld scanner keeps every code while the server is slow', async () => {
  const p = await person(plain, 'cashier', '/staff/till'); await p.route('**/staff/scan?*', async r => { await new Promise(f => setTimeout(f, 60)); await r.continue() }); await button(p, 'Clear').or(p.getByText('Scan the first product.')).first().waitFor(); if (await button(p, 'Clear').count()) await button(p, 'Clear').click()
  await p.evaluate(() => document.activeElement?.blur?.()); for (let i = 0; i < 5; i++) { await p.keyboard.type(codes.S01, { delay: 5 }); await p.keyboard.press('Enter') }
  await p.waitForFunction(() => document.querySelector('main li .text-lg')?.innerText === '5')
})
test('R053 a blocked camera says how to go on', async () => {
  const c = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--deny-permission-prompts'] })
  try { const p = await person(c, 'warehouse', '/staff/receive', 'ID', 390); await button(p, 'Scan with the camera').click(); await see(dialog(p), /blocking the camera|camera is unavailable/) } finally { await c.close() }
})
test('R054 prices show per product, the basket survives another screen and change stays on screen', async () => {
  const p = await person(plain, 'cashier', '/staff/till', 'MY'); await p.getByLabel('Cash in the drawer').first().fill('500000'); await button(p, 'Open the till').click(); await see(p, 'Scan the first product.')
  await beam(p, my.S01); await see(p, 'Pagi 30 ml'); await beam(p, my.S01); await p.waitForFunction(() => document.querySelector('main li .text-lg')?.innerText === '2'); await see(p, /RM\s?[\d.,]+ each/)
  await p.getByRole('link', { name: 'Stock and lots' }).first().click(); await see(p, 'Only released lots can be sold.'); await p.goBack(); await see(p, 'Your basket from before is still here.'); assert.equal(await p.locator('main li .text-lg').first().innerText(), '2')
  await button(p, 'Take payment').click(); const d = dialog(p), quick = d.getByRole('button', { name: /^RM/ }); await quick.last().click(); await see(d, /^Change RM/); await button(d, 'Complete sale').click()
  await see(p, /^Give RM.* change$/); await see(p, 'Cash received'); assert.match(await p.locator('article.receipt').innerText(), /Cash received\s*RM[^]*Change\s*RM/, 'the first receipt names what was handed over'); sale = p.url().split('/orders/')[1].split('/')[0]
  await beam(p, my.S01); await p.waitForURL(/staff\/till$/); await p.waitForFunction(() => document.querySelector('main li .text-lg')?.innerText === '1')
  await p.evaluate(() => document.activeElement?.blur?.()); await p.keyboard.press('F2'); await p.keyboard.type('Sela'); await p.locator('section li button').filter({ hasText: 'Sela 30 ml' }).first().click(); await button(p, 'One more Sela 30 ml').waitFor(); await p.waitForFunction(() => !document.getElementById('till-pay').disabled); await p.keyboard.press('F8'); await see(dialog(p), /^RM/)
})
test('R054 a new product shuts "Take payment" in the same moment, until its price is in', async () => {
  const p = await person(plain, 'cashier', '/staff/till', 'MY'); await see(p, 'Scan the first product.'); await beam(p, my.S01); await see(p, /RM\s?[\d.,]+ each/); await p.waitForFunction(() => !document.getElementById('till-pay').disabled)
  await p.evaluate(() => { new MutationObserver(() => { if (document.querySelector('[aria-label="One more Sela 30 ml"]') && !window.asked) { window.asked = true; window.shut = document.getElementById('till-pay').disabled } }).observe(document.body, { childList: true, subtree: true }) })
  await p.locator('section li button').filter({ hasText: 'Sela 30 ml' }).first().click(); await button(p, 'One more Sela 30 ml').waitFor(); assert.equal(await p.evaluate(() => window.shut), true, 'the old total can not be paid')
  await p.waitForFunction(() => !document.getElementById('till-pay').disabled); await p.keyboard.press('F8'); await see(dialog(p), /^RM/)
})
test('R055 the receipt fits 80 mm and 58 mm rolls, prints alone and its bars read back', async () => {
  const p = await person(plain, 'manager', `/staff/orders/${sale}/receipt`, 'MY'); await see(p, 'Copy'); assert.ok(!(await p.locator('article.receipt').innerText()).includes('Cash received')); const o = await api(p, 'order?id=' + sale)
  await p.emulateMedia({ media: 'print' })
  for (const mm of [80, 58]) {
    await p.setViewportSize({ width: Math.floor((mm - 6) / 25.4 * 96), height: 900 })
    const r = await p.evaluate(() => { const a = document.querySelector('.receipt'), b = a.getBoundingClientRect(); return { right: b.right, wide: innerWidth, spill: [...a.querySelectorAll('*')].filter(e => { const x = e.getBoundingClientRect(); return x.right > b.right + 1 || x.left < b.left - 1 }).length, others: [...document.querySelectorAll('nav, button, header a, select')].filter(e => e.checkVisibility()).length } })
    assert.ok(r.right <= r.wide + 1, `${mm} mm`); assert.equal(r.spill, 0); assert.equal(r.others, 0, 'only the receipt prints')
    const pdf = (await p.pdf({ width: mm + 'mm', height: '200mm' })).toString('latin1'); assert.equal(pdf.match(/\/Type \/Page\b/g).length, 1)
  }
  const box = await p.locator('.receipt svg').evaluate(e => ({ rects: [...e.querySelectorAll('rect')].map(r => [+r.getAttribute('x'), +r.getAttribute('width')]), all: +e.getAttribute('viewBox').split(' ')[2] })), k = 3, w = box.all * k, data = new Uint8Array(w * 40).fill(255)
  for (const [x, n] of box.rects) for (let y = 0; y < 40; y++) data.fill(0, y * w + x * k, y * w + (x + n) * k)
  assert.equal(readPicture({ width: w, height: 40, data }), o.number); assert.ok(bars(o.number).length)
  await p.emulateMedia({ media: 'screen' }); await p.setViewportSize({ width: 1280, height: 900 }); await p.goto(base + '/staff/orders'); await p.getByLabel('Order number').fill(o.number.toLowerCase()); await p.keyboard.press('Enter'); await p.waitForURL(u => u.pathname.endsWith(sale))
})
test('R036 a whole place is counted with a scanner and only differences wait for approval', async () => {
  const w = await person(plain, 'warehouse', '/staff/transfers?part=sheet', 'MY', 390), lots = (await api(w, 'lots')).items, at = (await api(w, 'organisation')).locations.find(l => l.kind === 'store'), have = l => l.stock.find(s => s.location === at.id && s.bucket === 'available')?.qty ?? 0, a = lots.find(l => l.sku_code === 'S01' && have(l)), b = lots.find(l => l.sku_code === 'S02' && have(l))
  await p0(w, at.name); await w.getByLabel(new RegExp(a.code)).waitFor(); assert.ok(!(await w.locator('main').innerText()).match(/system/i))
  await beam(w, a.code); await beam(w, a.code); await w.waitForFunction(c => [...document.querySelectorAll('main li')].find(l => l.innerText.includes(c)).querySelector('input').value === '2', a.code)
  await w.getByLabel(new RegExp(b.code)).fill(String(have(b))); await beam(w, 'NOT-HERE'); await see(w, 'This lot or product is not recorded here.'); await button(w, 'Send counts (2)').click(); await see(w, 'Counts sent: 2.')
  const m = await person(plain, 'manager', '/staff/transfers?part=counts', 'MY'), open = (await api(m, 'lots')).counts; assert.deepEqual(open.map(c => c.lot_code), [a.code]); await see(m, a.code)
})
const p0 = (w, name) => w.getByRole('radio', { name }).check({ force: true })
test('R036 lots are found by product barcode', async () => {
  const w = await person(plain, 'warehouse', '/staff/lots'); await w.getByLabel('Search').fill(codes.S01); await w.locator('main tbody tr').filter({ hasText: 'Sela' }).first().waitFor({ state: 'detached' }); assert.ok(await w.locator('main tbody tr').filter({ hasText: 'S01-' }).count())
})
test('R062 a warehouse worker picks with a handheld scanner and never touches the field', async () => {
  const m = await person(plain, 'manager', '/staff', 'MY'), shop = (path, body) => m.evaluate(async ([path, body]) => { const r = await fetch('/api/v1/shop/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Error(path + JSON.stringify(j)); return j }, [path, body])
  const at = (await api(m, 'organisation')).locations.find(l => l.kind === 'store').id, items = (await api(m, 'catalogue')).items, q = await shop('quote', { market: 'MY', location: at, lines: ['S01', 'S02'].map(c => ({ sku: items.find(k => k.code === c).id, qty: 1 })), fulfil: 'pickup' }), o = await shop('order', { quote: q.id, secret: 'cd'.repeat(24), total: q.total, lang: 2 })
  await post(m, 'tender.record', { order: o.id, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'TRF-PICK-1' })
  const w = await person(plain, 'warehouse', '/staff/dispatch', 'MY', 390), v = await api(w, 'order?id=' + o.id); await w.locator('main tr, main li').filter({ hasText: v.number }).first().getByRole('link', { name: 'Start picking' }).click(); const d = dialog(w); await see(d, 'Lot 1 of 2')
  for (const h of v.holds) { const code = my[v.lines.find(l => l.id === h.line).code]; await d.getByText('Scan the pack').or(d.getByLabel(/pack/i)).first().waitFor(); await beam(w, code); await d.getByLabel('Scan or type the lot number').waitFor(); await beam(w, h.lot_code); await button(d, h === v.holds.at(-1) ? 'Sealed, no leak. Goods are ready' : 'Sealed, no leak').click() }
  await d.waitFor({ state: 'detached' }); await w.waitForURL(u => u.pathname === '/staff/dispatch' && u.searchParams.get('did') === 'pick' && u.searchParams.get('order') === o.id); assert.ok((await api(w, 'order?id=' + o.id)).holds.every(h => h.state === 'picked'))
  await w.goto(base + '/staff/orders/' + o.id); assert.match(await w.locator('[aria-current=step]').innerText(), /Handed over/)
})
test('R104 a personal label is previewed, approved by someone else, printed alone and printed again', async () => {
  const a = await person(plain, 'adviser', '/staff/visits?part=labels', 'MY', 390), number = (await api(await person(plain, 'manager', '/staff', 'MY'), 'order?id=' + sale)).number
  await button(a, 'New label').click(); const d = dialog(a); await d.getByLabel('Order number').fill(number); await d.getByLabel('Label', { exact: true }).fill('Untuk ★'); await see(d, /Use only letters/); await d.getByLabel('Label', { exact: true }).fill('Untuk Aina'); assert.equal(await d.locator('[data-label]').innerText(), 'Untuk Aina')
  await d.getByLabel(/leaves the warning/).check(); assert.ok(await button(d, 'Save').isDisabled()); await d.getByLabel('Customer approved the proof').check(); await button(d, 'Save').click(); await button(a, 'Ask for approval').waitFor()
  // Someone else corrects the text while this window is open: it is taken over, and both checks are asked again.
  const id = new URL(a.url()).pathname.split('/').pop(), r = await api(a, 'doc?id=' + id); await a.getByRole('button', { name: 'Change the text' }).click(); await d.getByLabel(/leaves the warning/).check(); await d.getByLabel('Customer approved the proof').check(); await post(a, 'doc.save', { id, rev: r.rev, kind: 'personal', subject: r.subject, data: { ...r.data, label: 'Untuk Aisyah' } })
  await button(d, 'Save').click(); await see(d, 'Someone else has just changed this'); assert.equal(await d.getByLabel('Label', { exact: true }).inputValue(), 'Untuk Aisyah'); assert.equal(await d.getByLabel('Customer approved the proof').isChecked(), false); await d.getByLabel(/leaves the warning/).check(); await d.getByLabel('Customer approved the proof').check(); const slow = r => setTimeout(() => r.continue(), 1500); await a.route(/staff\/doc\?/, slow); await button(d, 'Save').click(); await d.waitFor({ state: 'detached' })
  await button(a, 'Ask for approval').click(); await dialog(a).getByLabel('Reason').fill('Proof seen'); await button(dialog(a), 'Ask for approval').click(); await see(a, 'Someone else has to approve it.'); await a.unroute(/staff\/doc\?/, slow)
  const m = await person(plain, 'manager', new URL(a.url()).pathname, 'MY'); await button(m, 'Approve').click(); await dialog(m).getByLabel('Reason').fill('Spelling checked'); await button(dialog(m), 'Approve').click(); await see(m, 'Ready to print')
  await a.reload(); await button(a, 'Print').click(); await see(a, 'The text can no longer change.'); await button(a, 'Print again').click(); await dialog(a).getByLabel('Reason').fill('Smudged'); await button(dialog(a), 'Print again').click(); await dialog(a).waitFor({ state: 'detached' })
  await a.emulateMedia({ media: 'print' }); const pdf = (await a.pdf({ preferCSSPageSize: true })).toString('latin1'); assert.equal(pdf.match(/\/Type \/Page\b/g).length, 1); const box = pdf.match(/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/).slice(1).map(x => Math.round(x / 72 * 25.4)); assert.deepEqual(box, [50, 25])
  assert.equal(await a.locator('button:visible, nav:visible').count(), 0)
})
test('a pickup code on the customer\'s phone is read by the till\'s camera and hands the order over once', async () => {
  const m = await person(plain, 'manager', '/staff', 'MY'), shop = (path, body) => m.evaluate(async ([path, body]) => { const r = await fetch('/api/v1/shop/' + path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-rona': '1' }, body: JSON.stringify(body) }), j = await r.json(); if (!r.ok) throw Error(path + JSON.stringify(j)); return j }, [path, body])
  const at = (await api(m, 'organisation')).locations.find(l => l.kind === 'store').id, items = (await api(m, 'catalogue')).items, secret = 'EFGH'.repeat(10), q = await shop('quote', { market: 'MY', location: at, lines: [{ sku: items.find(k => k.code === 'S02').id, qty: 1 }], fulfil: 'pickup' }), o = await shop('order', { quote: q.id, secret, total: q.total, lang: 2 })
  await post(m, 'tender.record', { order: o.id, kind: 'transfer', amount: q.total, evidence: 'provider_confirmed', reference: 'TRF-CAM-1' }); const h = (await api(m, 'order?id=' + o.id)).holds[0], w = await person(plain, 'warehouse', '/staff', 'MY'); await post(w, 'pick.confirm', { order: o.id, items: [{ hold: h.id, barcode: my.S02, lot_code: h.lot_code, seal_ok: true, leak_ok: true }] })
  const code = (await shop('lookup', { secret })).pickup; assert.match(code, /^\S{10}$/)
  // What the shop draws for the customer is the same code.
  const buyer = await (await plain.newContext({ viewport: { width: 390, height: 844 } })).newPage(); await buyer.goto(base + '/my/en/order'); const key = buyer.locator('main').getByRole('textbox').first(); await key.fill(secret); await key.press('Enter')
  const drawn = await buyer.getByRole('img', { name: 'Pickup code as a barcode' }).evaluate(e => ({ rects: [...e.querySelectorAll('rect')].map(r => [+r.getAttribute('x'), +r.getAttribute('width')]), all: +e.getAttribute('viewBox').split(' ')[2], wide: e.getBoundingClientRect().width })), width = drawn.all * 3, data = new Uint8Array(width * 40).fill(255)
  for (const [x, n] of drawn.rects) for (let y = 0; y < 40; y++) data.fill(0, y * width + x * 3, y * width + (x + n) * 3)
  assert.equal(readPicture({ width, height: 40, data }), code); assert.ok(drawn.wide > drawn.all * 1.4, `bars of at least 1.4 px on a phone, got ${drawn.wide / drawn.all}`)
  film(join(dir, 'code.y4m'), [code]); const phone = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + join(dir, 'code.y4m')] })
  try {
    const c = await person(phone, 'cashier', '/staff/orders?do=collect', 'MY', 390, { permissions: ['camera'] }); await button(dialog(c), 'Scan the customer\'s code').click(); await c.waitForURL(/orders\/or_/); await see(c, 'Give these goods to the customer'); await c.getByText(h.lot_code).first().waitFor()
    assert.equal((await api(c, 'order?id=' + o.id)).state, 'done')
    // The same code again is refused, and it stays in the field with its reason.
    await c.goto(base + '/staff/orders?do=collect'); await button(dialog(c), 'Scan the customer\'s code').click(); await dialog(c).locator('[role=alert]').first().waitFor(); assert.equal(await dialog(c).getByLabel('Code').inputValue(), code)
  } finally { await phone.close() }
})
test('no screen raised a script or security-policy error', () => assert.deepEqual(trouble, []))
