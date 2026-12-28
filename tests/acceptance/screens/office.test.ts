// The care, trade and administration screens: one figure first, and as few presses as the rules allow.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const dialog = (p: any) => p.locator('dialog[open]').first(), day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10)

for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: an overdue care request is taken on with one press and started without a reason`, async () => {
  const p = await x.staff('manager', market, '/staff', size); await setLang(p, 2); await p.goto(x.base + '/staff/care'); await p.locator('main h1').first().waitFor()
  await p.getByRole('button', { name: 'New request' }).click(); const d = dialog(p); await d.getByLabel('Topic').fill('Example pump'); await d.getByLabel(/^Note/).fill('Example note'); await d.getByLabel('Due').fill(day(-2)); await d.getByLabel(/^Owner/).selectOption({ index: 0 })
  await d.getByRole('button', { name: 'Save' }).click(); await dialog(p).getByRole('button', { name: 'Take this on' }).click(); await p.waitForFunction(() => ![...document.querySelectorAll('dialog[open] button')].some(b => b.textContent === 'Take this on'))
  assert.equal(await dialog(p).getByRole('button', { name: 'Mark as closed' }).isDisabled(), true, 'closing still needs a reason')
  await dialog(p).getByRole('button', { name: 'Start work' }).click(); await dialog(p).getByRole('button', { name: 'Wait for a reply' }).waitFor(); await p.keyboard.press('Escape')
  const focus = p.locator('main section', { has: p.getByRole('heading', { name: 'Past due' }) }); assert.equal((await focus.locator('p').first().innerText()).trim(), '1'); assert.deepEqual(await sound(p, 'care'), [])
})
test('the menu brings the page you are on into view', async () => {
  const p = await x.staff('owner', 'ID', '/staff/launch'), at = p.locator('aside [aria-current]'); await at.waitFor(); const b = (await at.boundingBox())!; assert(b.y >= 0 && b.y + b.height <= p.viewportSize()!.height)
})
/** The same person with every role held in one store only, as the server would describe them. */
const near = (p: any, company: string[]) => p.route('**/api/v1/staff/me', async (r: any) => { const a = await r.fetch(), me = await a.json(); await r.fulfill({ response: a, json: { ...me, grants: me.grants.map((g: any) => ({ ...g, location: 'one-store' })), can: me.can.filter((op: string) => !company.includes(op)) } }) })
for (const size of [undefined, small]) test(`a store role reads why company actions are missing${size ? ' on a phone' : ''}`, async () => {
  const p = await x.staff('owner', 'ID', '/staff', size); await setLang(p, 2); await near(p, ['staff.invite', 'staff.grants', 'staff.suspend', 'location.save', 'location.source'])
  for (const [path, words] of [['/staff/people', 'Inviting people'], ['/staff/organisation', 'Adding locations']]) { await p.goto(x.base + path); await p.getByText('Your role covers certain locations only').waitFor(); assert.ok(await p.getByText(words).isVisible()); assert.equal(await p.getByRole('button', { name: /Invite staff|Change access|Add location/ }).count(), 0); assert.deepEqual(await sound(p, path), []) }
})
for (const size of [undefined, small]) test(`an invitation says what a store role can and cannot do before it is sent${size ? ' on a phone' : ''}`, async () => {
  const p = await x.staff('owner', 'MY', '/staff', size); await setLang(p, 2); await p.goto(x.base + '/staff/people'); await p.getByRole('button', { name: 'Invite staff' }).click(); const d = dialog(p), role = d.getByLabel('Role'), place = d.getByLabel('Location')
  await role.selectOption('finance'); assert.equal(await d.getByText('Cannot', { exact: true }).count(), 0, 'a company role has no such limit'); await place.selectOption({ index: 1 }); await d.getByText('Cannot', { exact: true }).waitFor()
  const said = new Set<string>(); for (const r of await role.locator('option').evaluateAll((o: any[]) => o.map(x => x.value).filter(Boolean))) { await role.selectOption(r); const words = await d.innerText(); assert.ok(!words.includes('pp.reach'), r); said.add(words.split('Cannot')[1]) } assert.ok(said.size >= 8, 'each kind of role is explained in its own words'); assert.deepEqual(await sound(p, 'invite'), [])
})
const road = { ym: '2026-11', running: false, closed: false, months: [{ ym: '2026-12', closed: 0 }, { ym: '2026-11', closed: 0 }], next: 'payouts', steps: [{ id: 'tills', state: 'done', items: [] }, { id: 'payouts', state: 'open', items: [{ code: 'PAYOUT_GAP', n: 2 }] }, { id: 'bank', state: 'open', items: [{ code: 'BANK_OPEN', n: 3 }] }, { id: 'close', state: 'later', items: [{ code: 'CLOSE_BLOCKED' }] }, { id: 'file', state: 'later', items: [{ code: 'FILE_AFTER' }] }] }
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: the month end reads as one path with the next step in view`, async () => {
  const p = await x.staff('finance', market, '/staff', size); await setLang(p, 2); await p.route('**/api/v1/staff/month*', (r: any) => r.fulfill({ json: road }))
  for (const [path, at] of [['/staff/payments', 'Tills'], ['/staff/shifts', 'Tills'], ['/staff/settlement', 'Marketplace'], ['/staff/payments?part=bank', 'Bank'], ['/staff/books?ym=2026-11', 'Close'], ['/staff/filings?ym=2026-11', 'Tax file']]) {
    await p.goto(x.base + path); const bar = p.getByRole('complementary', { name: 'Next' }); await bar.waitFor(); assert.match(await bar.innerText(), /Marketplace payouts/); const b = (await bar.boundingBox())!; assert.ok(b.y >= 0 && b.y + b.height <= p.viewportSize()!.height + 1, path + ': the next step is in view')
    assert.match((await p.locator('nav[aria-label="Month-end steps"] [aria-current=step]').textContent())!, new RegExp(at)); assert.deepEqual(await sound(p, path), [])
  }
  await p.getByRole('complementary', { name: 'Next' }).getByRole('link').click(); await p.waitForURL('**/staff/settlement?tab=gaps'); assert.equal(await p.getByRole('tab', { name: /Differences/ }).getAttribute('aria-selected'), 'true')
  await p.goto(x.base + '/staff/month'); await p.getByRole('heading', { name: 'Still open' }).waitFor(); assert.deepEqual(await sound(p, 'month'), []); const list = await p.locator('main ol').first().innerText(); assert.ok(list.indexOf('Marketplace payouts') < list.indexOf('Bank matching') && !list.includes('Tills'), 'open steps first, finished ones apart')
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a payment asked to be sent back says so instead of asking twice, and names its order`, async () => {
  const p = await x.staff('finance', market, '/staff', size); await setLang(p, 2); const row = { kind: 'transfer', amount: 7500000, currency: market === 'ID' ? 'IDR' : 'MYR', note: 'late', person: 'someone', at: Date.now(), order_id: 'or_1', number: 'R-000077', total: 7500000 }
  await p.route('**/api/v1/staff/tenders*', (r: any) => r.fulfill({ json: { review: [{ ...row, id: 'tn_1', reference: 'ASKED-1', asked: true }, { ...row, id: 'tn_2', reference: 'FREE-1', asked: false }], refunds: [], unbanked: [] } }))
  await p.goto(x.base + '/staff/payments'); const [asked, free] = ['ASKED-1', 'FREE-1'].map(t => p.locator('main tr').filter({ hasText: t })); await asked.waitFor()
  assert.equal(await asked.getByRole('link', { name: 'Return waits for approval' }).getAttribute('href'), '/staff/approvals'); assert.equal(await asked.getByRole('button', { name: /^Send back/ }).count(), 0); assert.equal(await free.getByRole('button', { name: /^Send back/ }).count(), 1)
  assert.equal(await free.getByRole('link', { name: 'R-000077' }).count(), 1); assert.deepEqual(await sound(p, 'payments'), [])
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: money that marketplaces paid before the handover is not shown as a negative debt`, async () => {
  const p = await x.staff('finance', market, '/staff', size); await setLang(p, 2); let owed = -83401800
  await p.route('**/api/v1/staff/settlements*', async (r: any) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), owed } }) })
  await p.goto(x.base + '/staff/settlement'); const box = p.locator('main dl').first(); await box.getByText('Paid ahead by marketplaces').waitFor()
  const said = await box.innerText(); assert.ok(!/[-−]/.test(said) && !said.includes('Still owed'), said); assert.deepEqual(await sound(p, 'settlement'), [])
  owed = 5000; await p.reload(); await box.getByText('Still owed by marketplaces').waitFor()
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a lot too close to its end does not read as ready to sell, and no shipment starts with it`, async () => {
  const p = await x.staff('warehouse', market, '/staff', size); await setLang(p, 2); const view = (path: string) => p.evaluate(async (u: string) => (await fetch('/api/v1/staff/' + u)).json(), path)
  const old = ((await view('lots?n=1000')).items as any[]).find(l => l.state === 'released' && l.stock.some((s: any) => s.bucket === 'available')), end = Date.now() + 20 * 86400000, late = (l: any) => l.id === old.id ? { ...l, expiry: end } : l
  await p.route(/v1\/staff\/lots(\?|$)/, async (r: any) => { const a = await r.fetch(), j = await a.json(); await r.fulfill({ response: a, json: { ...j, items: j.items.map(late) } }) }); await p.route(/v1\/staff\/lot\?/, async (r: any) => { const a = await r.fetch(); await r.fulfill({ response: a, json: late(await a.json()) }) })
  await p.goto(x.base + '/staff/lots'); const row = p.locator('main tr').filter({ hasText: old.code }).first(); await row.waitFor(); assert.match(await row.innerText(), /too close to expiry/i); assert.deepEqual(await sound(p, 'lots'), [])
  await p.goto(x.base + '/staff/lots/' + old.id); await p.getByText('no longer sell it').waitFor(); assert.ok(!(await p.locator('main table').first().innerText()).includes('Ready to sell')); assert.deepEqual(await sound(p, 'lot'), [])
  const depot = old.stock.find((s: any) => s.bucket === 'available').location; await p.goto(x.base + '/staff/transfers'); await p.getByRole('button', { name: 'Fill up a store' }).click(); const d = dialog(p)
  await d.getByLabel('From').selectOption(depot); await d.getByLabel('To', { exact: true }).selectOption({ index: 1 }); await d.getByRole('textbox').first().waitFor(); for (const box of await d.getByRole('textbox').all()) await box.fill('1')
  const said = await d.innerText(); assert.match(said, /1 × /); assert.ok(!said.includes(old.code), 'its units are not sent')
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a closed quote still asks for its money and takes the payment`, async () => {
  const p = await x.staff('finance', market, '/staff', size), q = { id: 'dc_closed', rev: 1, state: 'closed', expires: Date.now() + 9e8, expired: false, account: 'a', account_name: 'Example Hotel', location: 'l', partial: true, lead_days: 7, min_units: 1, sample_allowance: 0, artwork: 'one', artwork_ok: 'one', deposit: 0, paid: 100000, total: 700000, tax: 0, lines: [{ sku: 'k', label: 'Example', qty: 6, held: 0, reserved: 0, sent: 2, unit: 350000, tax_bp: 0, tiers: [] }] }
  await setLang(p, 2); await p.route(/v1\/staff\/trade(\?|$)/, async (r: any) => r.fulfill({ json: { parcels: [], skus: [], accounts: [], quotes: [q] } }))
  const focus = (label: string) => p.locator('main section', { has: p.getByRole('heading', { name: label, exact: true }) }).locator('p').first(), due = /600,?\.?000|6,?000\.00/
  await p.goto(x.base + '/staff/trade'); await focus('Still to be paid by customers').waitFor(); assert.match(await focus('Still to be paid by customers').innerText(), due)
  await p.goto(x.base + '/staff/trade/quotes/dc_closed'); await focus('Still to be paid').waitFor(); assert.match(await focus('Still to be paid').innerText(), due); assert.deepEqual(await sound(p, 'closed quote'), [])
  await p.getByRole('button', { name: 'Record payment' }).click(); await dialog(p).getByLabel(/^Amount/).waitFor(); assert.match(await dialog(p).getByLabel(/^Amount/).inputValue(), due); assert.deepEqual(await sound(p, 'its payment'), [])
})
for (const [lang, name] of [[0, 'Piutang dari Lazada'], [1, 'Belum terima daripada Lazada'], [2, 'Owed by Lazada']] as const) test(`${['id', 'ms', 'en'][lang]}: the books name what a marketplace owes and show a closed month in full`, async () => {
  const p = await x.staff('finance', 'ID', '/staff', small); await setLang(p, lang)
  await p.route('**/api/v1/staff/books*', async (r: any) => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, ym: '2026-09', periods: [{ ym: '2026-09', state: 'closed' }], accounts: [...b.accounts, { account: 'receivable:lazada', amount: 766, balance: 766 }] } }) })
  await p.goto(x.base + '/staff/books?ym=2026-09'); await p.locator('main table').getByText(name, { exact: true }).waitFor()
  const room = await p.locator('main select').first().evaluate((s: HTMLSelectElement) => { const c = document.createElement('canvas').getContext('2d')!, y = getComputedStyle(s); c.font = y.font; return s.clientWidth - parseFloat(y.paddingLeft) - parseFloat(y.paddingRight) - c.measureText(s.selectedOptions[0].text).width })
  assert.ok((await p.locator('main select').first().evaluate((s: HTMLSelectElement) => s.selectedOptions[0].text)).includes(' · ')); assert.ok(room >= 20, `the month is cut off: ${room}`); assert.deepEqual(await sound(p, 'books'), [])
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a payout paper below zero is ticked together with the payout it was taken off`, async () => {
  const p = await x.staff('finance', market, '/staff', size), route = market === 'ID' ? 'lazada-id' : 'lazada-my', paper = (id: string, net: number) => ({ id, ext: id, net, declared: net, banked: 0, day: '2026-12-10', state: 'current', rev: 1, route, connection: 'c' }), sent: any[] = []; await setLang(p, 2)
  await p.route('**/api/v1/staff/settlements*', async (r: any) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), statements: [paper('PAPER-HIGH', 1000000), paper('PAPER-LOW', -300000)], bank: [{ id: 'be1', reference: 'TRF-9', amount: 700000, day: '2026-12-11', state: 'open' }] } }) })
  p.on('request', (r: any) => { if (r.method() === 'POST' && /bank.match/.test(r.url() + r.postData())) sent.push(JSON.parse(r.postData())) })
  await p.goto(x.base + '/staff/payments?part=bank'); await p.locator('main tr').filter({ hasText: 'TRF-9' }).getByRole('button').first().click(); const d = dialog(p); await d.getByLabel(/PAPER-HIGH · Lazada/).check(); await d.getByLabel(/PAPER-LOW · Lazada/).check()
  await d.getByText('The amounts agree', { exact: false }).or(d.getByRole('status')).first().waitFor(); assert.deepEqual(await sound(p, 'match'), []); await d.getByRole('button', { name: 'Match', exact: true }).click(); await p.waitForTimeout(500)
  const said = (s: any) => (s.input ?? s).targets.map((t: any) => t.amount); assert.deepEqual(said(sent[0]).sort(), [-300000, 1000000])
  await p.goto(x.base + '/staff/settlement?tab=bank'); await p.getByRole('button', { name: /TRF-9/ }).click(); await dialog(p).getByLabel(/PAPER-LOW .* taken off/).check(); await dialog(p).getByLabel(/^PAPER-HIGH/).fill(market === 'ID' ? '1000000' : '10000.00'); assert.deepEqual(await sound(p, 'payout match'), [])
  await dialog(p).locator('button[type=submit]').click(); await p.waitForTimeout(500); assert.deepEqual(said(sent[1]).sort(), [-300000, 1000000])
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: a claimed parcel is marked as lost or delivered from the parcel list`, async () => {
  const p = await x.staff('manager', market, '/staff', size), sent: any[] = []; await setLang(p, 2)
  await p.route('**/api/v1/staff/dispatch*', async (r: any) => { const a = await r.fetch(), b = await a.json(), at = b.orders[0]?.location ?? (await (await p.request.get(x.base + '/api/v1/staff/me')).json()).locations?.[0]; await r.fulfill({ response: a, json: { ...b, parcels: [{ id: 'pa1', order_id: 'or1', number: 'R-000077', state: 'claim', tracking: 'TRK-7', at: Date.now(), origin: 'web', ...(at ? { location: at } : {}) }] } }) })
  p.on('request', (r: any) => { if (r.method() === 'POST' && /parcel\.lost/.test(r.url() + r.postData())) sent.push(JSON.parse(r.postData())) })
  await p.goto(x.base + '/staff/dispatch?part=parcels'); await p.getByRole('button', { name: 'Mark as lost' }).click(); const d = dialog(p); await d.getByText('the buyer can be paid back', { exact: false }).waitFor(); await d.locator('textarea, input').first().fill('Carrier wrote'); assert.deepEqual(await sound(p, 'lost'), [])
  await d.locator('button[type=submit]').click(); await p.waitForTimeout(500); assert.equal((sent[0].input ?? sent[0]).id, 'pa1')
  await p.keyboard.press('Escape'); await p.goto(x.base + '/staff/dispatch?part=parcels'); await p.locator('main').getByRole('button', { name: /^Update/ }).last().click(); await dialog(p).getByText('turned up after all', { exact: false }).waitFor()
})
for (const [market, size] of [['ID', undefined], ['MY', small]] as const) test(`${market}: what a customer asked reads in the language of the staff, and its order leads to it`, async () => {
  const p = await x.staff('manager', market, '/staff', size), order = 'or_asked'; await setLang(p, market === 'ID' ? 0 : 1)
  const data = { topic: 'Customer: return', order, location: 'none', note: '1 × Pagi, 30 ml. sealed. mind. Too sweet. For me', due: day(-1), owner: 'st_left' }, row = { id: 'dc_asked', kind: 'care', subject: '', state: 'open', rev: 1, updated: Date.now(), data, unheld: 1, next: [] }, hide = { ...row, id: 'dc_done', state: 'closed', data: { ...data, topic: 'Erasure request', note: '-' } }
  await p.route('**/api/v1/staff/docs?*', (r: any) => r.fulfill({ json: { items: [row, hide], sums: { open: 140, late: 120, unheld: 7 } } })); await p.route('**/api/v1/staff/doc?*', (r: any) => r.fulfill({ json: { ...(r.request().url().includes('dc_done') ? hide : row), history: [] } }))
  const nothing = { lines: [], holds: [], tenders: [], refunds: [], parcels: [], returns: [], external: [], asked: [] }
  await p.route('**/api/v1/staff/order?*', (r: any) => r.fulfill({ json: { ...nothing, id: order, number: 'R-000077', origin: 'web', channel: 'web', fulfil: 'pickup', state: 'done', pay: 'paid', currency: market === 'ID' ? 'IDR' : 'MYR', total: 0, tax: 0, fee: 0, day: day(0), at: Date.now(), location: 'none', gift: {}, asks: [{ id: 'dc_asked', state: 'open', at: 1, topic: data.topic, note: data.note, due: data.due }] } }))
  const [asks, mind, erase, nobody] = market === 'ID' ? ['Pelanggan ingin mengembalikan barang', 'Berubah pikiran', 'Permintaan hapus data', 'belum ada'] : ['Pelanggan ingin memulangkan barang', 'Berubah fikiran', 'Permintaan padam data', 'belum ada']
  await p.goto(x.base + '/staff/orders/' + order); const link = p.locator('main').getByRole('link', { name: asks }); await link.waitFor(); const said = await p.locator('main tr', { hasText: asks }).innerText(); assert(said.includes(mind) && said.includes('Too sweet. For me') && !/sealed|mind\b/.test(said), said); assert.deepEqual(await sound(p, 'order'), [])
  await link.click(); const d = dialog(p); await d.getByText(mind, { exact: false }).waitFor(); const open = await d.innerText(); assert(!open.includes('st_left') && open.toLowerCase().includes(nobody) && !/sealed/.test(open), open); assert.deepEqual(await sound(p, 'care request'), [])
  await p.keyboard.press('Escape'); const focus = await p.locator('main section').first().innerText(); assert(/120/.test(focus) && /140/.test(focus) && /\b7\b/.test(focus), focus)
  // A link to a finished request opens it, although the list hides the finished ones.
  await p.goto(x.base + '/staff/care?id=dc_done'); await d.getByText(erase).first().waitFor()
})
test('a title of two lines keeps clear of the line below it on a phone', async () => {
  const p = await x.staff('manager', 'ID', '/staff', small); await setLang(p, 2); await p.route('**/api/v1/staff/docs?*', (r: any) => r.fulfill({ json: { items: [{ id: 'dc_1', kind: 'issue', subject: '', state: 'open', rev: 1, updated: 1, unheld: 1, next: [], data: { topic: 'A rather long title that needs more than one line on a small phone', due: day(1), owner: '' } }], sums: { open: 1, late: 0, unheld: 1 } } }))
  await p.goto(x.base + '/staff/operations'); const b = p.locator('main tbody tr button').first(); await b.waitFor(); const [title, next] = await p.locator('main tbody tr').first().evaluate((tr: any) => { const r = document.createRange(); r.selectNodeContents(tr.querySelector('button')); const owner = [...tr.children].at(-2).getBoundingClientRect(); return [r.getBoundingClientRect(), owner].map(q => ({ top: q.top, bottom: q.bottom, height: q.height })) })
  assert(title.height > 40, 'two lines'); assert(next.top >= title.bottom - 1, JSON.stringify([title, next]))
})
