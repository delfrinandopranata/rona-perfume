// Amounts in rupiah: what the field shows is what is sent, and an unclear amount is never sent.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())
const dialog = (p: any) => p.locator('dialog[open]').first(), digits = (s: string) => s.replace(/\D/g, '')
/** A purchase order for one unit, so that its total is the amount that was understood. */
async function form(market: string, size?: Record<string, unknown>) {
  const p = await x.staff('buyer', market, '/staff', { ...size, permissions: ['clipboard-read', 'clipboard-write'] }); await setLang(p, 2); await p.route('**/api/v1/staff/reorder**', async (r: any) => r.fulfill({ json: { send: [], basis: '', items: [{ sku, code: 'P01', volume_ul: 1, name: 'Example', field: 'house', location: 'One', store: 'One', free: 0, transit: 0, demand: 9, incoming: 0, suggest: 1 }] } })); await p.route('**/api/v1/staff/bought**', async (r: any) => r.fulfill({ json: { items: [] } }))
  const items = await p.evaluate(async () => (await (await fetch('/api/v1/staff/catalogue')).json()).items), sku = items.find((k: any) => k.house_kind === 'partner').id; await p.goto(x.base + '/staff/transfers?part=reorder'); await p.getByRole('button', { name: /^Check and order/ }).click()
  const d = dialog(p), who = d.getByLabel('Supplier'); if (await who.count()) await who.selectOption({ index: 1 }); await d.getByLabel('Ordered').fill('1'); const box = d.locator('input.pl-10').first(), go = d.locator('button[type=submit]')
  /** The amount in the smallest unit, or null when the form will not send it. */
  const read = async () => { await p.waitForTimeout(30); return await go.isEnabled() ? await d.locator('b.text-lg').innerText().then((t: string) => Number(digits(t)) * (/[-−]/.test(t) ? -1 : 1)) : null }
  const paste = async (t: string, all = true) => { await box.focus(); if (all) await p.keyboard.press('Control+a'); await p.evaluate((t: string) => navigator.clipboard.writeText(t), t); await p.keyboard.press('Control+v') }
  const clear = async () => { await box.focus(); await p.keyboard.press('Control+a'); await p.keyboard.press('Backspace') }
  return { p, d, box, go, read, paste, clear }
}
for (const size of [undefined, small]) {
  const at = size ? ' on a phone' : ''
  test(`[R010.1 R041.3] rupiah typed and edited in the middle keeps every digit${at}`, async () => {
    const { p, box, read, clear } = await form('ID', size), bad: string[] = [], is = async (what: string, text: string, value: number) => { const t = await box.inputValue(), v = await read(); if (t !== text || v !== value) bad.push(`${what}: shows ${t} and means ${v}, expected ${text}`) }
    await clear(); await box.pressSequentially('1500000'); await is('typed', '1.500.000', 1500000); await p.keyboard.press('Backspace'); await is('last digit gone', '150.000', 150000)
    // The caret is put after the second digit, and three digits go in one by one.
    await clear(); await box.pressSequentially('1200000'); await p.keyboard.press('Home'); await p.keyboard.press('ArrowRight'); await p.keyboard.type('345'); await is('typed in the middle', '1.345.200.000', 1345200000); await p.keyboard.press('Backspace'); await is('one back', '134.200.000', 134200000)
    await clear(); await box.pressSequentially('1234567'); await p.keyboard.press('Home'); for (const [k, left] of [['Delete', '234567'], ['Delete', '34567'], ['Delete', '4567'], ['Delete', '567']]) { await p.keyboard.press(k); await is('Delete at the start', left.replace(/\B(?=(\d{3})+$)/g, '.'), +left) }
    await clear(); await box.pressSequentially('1234567'); for (const left of ['123456', '12345', '1234', '123', '12', '1']) { await p.keyboard.press('Backspace'); await is('Backspace at the end', left.replace(/\B(?=(\d{3})+$)/g, '.'), +left) }
    // Backwards over a point from the middle removes digits, never nothing for ever.
    await clear(); await box.pressSequentially('1234567'); for (let i = 0; i < 3; i++) await p.keyboard.press('ArrowLeft'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); const rest = digits(await box.inputValue()); if (!rest.endsWith('567') || rest.length > 5 || await read() !== +rest) bad.push('Backspace in the middle: ' + await box.inputValue()); await clear(); assert.equal(await read(), null); await p.keyboard.type('007'); await is('zeros first', '7', 7); assert.deepEqual(bad, [])
  })
  test(`[R010.1 R041.3] pasted rupiah is read as written or not at all${at}`, async () => {
    const { p, box, read, paste, clear } = await form('ID', size), bad: string[] = [], one = async (t: string, ok: (number | null)[], how: string) => { const v = await read(); if (!ok.includes(v)) bad.push(`${how} "${t}": the field shows "${await box.inputValue()}" and means ${v}`) }
    const cases: [string, (number | null)[]][] = [['1500000', [1500000]], ['1.500.000', [1500000]], ['Rp 1.500.000', [1500000, null]], ['Rp1.500.000,00', [1500000, null]], ['1.500.000,00', [1500000, null]], ['1500000.00', [1500000, null]], ['1,500,000', [1500000, null]], ['1,500,000.00', [1500000, null]], [' 250.000 ', [250000, null]], ['12.50', [null]], ['1.50', [null]], ['12,5', [null]], ['-5000', [null, -5000]], ['1e6', [null]], ['5 000', [5000, null]]]
    for (const [t, ok] of cases) { await clear(); await paste(t); await one(t, ok, 'pasted into an empty field'); await box.blur(); await one(t, ok, 'after leaving the field') }
    // The same over an amount that is there, of every length, because the field compares the two.
    for (const was of ['5', '50', '500', '5000', '50000', '500000']) for (const [t, ok] of cases) { await clear(); await box.pressSequentially(was); await paste(t); await one(t, ok, `pasted over ${was}`) }
    await p.context().close(); assert.deepEqual(bad, [])
  })
}
test('[R010.1 R041.3] rupiah: the amount that is shown is the amount that is sent', async () => {
  const { p, box, go, d } = await form('ID'); let sent: any = null; await p.route('**/do/po.save', async (r: any) => { sent = JSON.parse(r.request().postData()); await r.fulfill({ json: { id: 'po_x' } }) }); await box.pressSequentially('275500'); assert.equal(await box.inputValue(), '275.500'); assert.match(await d.innerText(), /275\.500|275,500/); await go.click(); await dialog(p).waitFor({ state: 'detached' }); assert.equal(sent.lines[0].unit_cost, 275500)
})
test('[R010.1 R041.3] ringgit keeps its sen and is never grouped as rupiah', async () => {
  const { box, read, clear, paste } = await form('MY'); for (const [t, v] of [['12.50', 1250], ['1250', 125000], ['0.05', 5]] as const) { await clear(); await box.pressSequentially(t); assert.equal(await box.inputValue(), t); assert.equal(await read(), v); await clear(); await paste(t); assert.equal(await read(), v) }
})
