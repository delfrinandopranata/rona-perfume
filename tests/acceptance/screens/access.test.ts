// The points of the A11Y Project's checklist (a11yproject.com/checklist) that the rule checker of the other screen tests can't see.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { setLang, site, small, sound } from '../lib/screens.ts'
import type { Site } from '../lib/screens.ts'

let x: Site
before(async () => { x = await site() }); after(() => x?.close())

test('[R117] a form sent with gaps lists them above, and each one leads to its field', { timeout: 120000 }, async () => {
  const p = await x.staff('buyer', 'ID', '/staff/fragrances', small); await setLang(p, 2); await p.reload(); await p.getByRole('button', { name: 'New fragrance' }).first().click()
  const d = p.locator('dialog[open]'); await d.locator('button[type=submit]').click(); const list = d.getByText(/^\d+ answers are missing:$/); await list.waitFor()
  const gaps = list.locator('xpath=..').getByRole('button'), n = await gaps.count(); assert.equal(await list.textContent(), `${n} answers are missing:`); assert.equal(await d.locator('[aria-invalid=true],fieldset[data-bad]').count(), n)
  const last = gaps.last(), name = (await last.textContent())!; await last.click(); assert.equal(await p.evaluate(() => (document.activeElement as HTMLInputElement).labels?.[0]?.textContent), name)
  assert.deepEqual(await sound(p, 'gaps'), []); await p.context().close()
})
test('[R117] a list drawn as cards on a phone is still a table to a screen reader', { timeout: 120000 }, async () => {
  const p = await x.staff('warehouse', 'ID', '/staff/lots', small); await setLang(p, 2); await p.reload(); const table = p.locator('main table').first(); await table.waitFor()
  assert.deepEqual(await table.evaluate(e => [getComputedStyle(e).display, e.getAttribute('role'), document.getElementById(e.getAttribute('aria-labelledby')!)?.tagName, ...['thead', 'tbody', 'tr', 'th', 'td'].map(k => [...new Set([...e.querySelectorAll(k)].map(y => y.getAttribute('role')))].join())]), ['block', 'table', 'CAPTION', 'rowgroup', 'rowgroup', 'row', 'columnheader', 'cell'])
  await p.context().close()
})
test('[R117] the words inside an empty field can be read', { timeout: 120000 }, async () => {
  const p = await x.staff('care', 'ID', '/staff/customers', {}); await p.locator('main input').first().waitFor()
  const q = await p.evaluate(() => { const e = document.querySelector<HTMLInputElement>('main input')!; e.placeholder = 'x'
    const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!, lum = (v: string) => { c.fillStyle = '#fffefa'; c.fillRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); const f = (n: number) => { n /= 255; return n <= .03928 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4 }, [r, g, b] = c.getImageData(0, 0, 1, 1).data; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
    const a = lum(getComputedStyle(e, '::placeholder').color), b = lum(getComputedStyle(e).backgroundColor); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) })
  assert(q >= 4.5, q.toFixed(2)); await p.context().close()
})
test('[R117] with high contrast colours the chosen page, part and tab still stand out, and every button has an edge', { timeout: 120000 }, async () => {
  for (const [who, to] of [['finance', '/staff/filings'], ['warehouse', '/staff/transfers'], ['marketing', '/staff/publishing'], ['cashier', '/staff/till']] as const) {
    const p = await x.staff(who, 'ID', to, { forcedColors: 'active' }); await p.locator('main h1').first().waitFor(); await p.locator('nav a[aria-current=page]').first().waitFor()
    const { chosen, bare } = await p.evaluate(() => {
      const shown = (e: Element) => !!(e as HTMLElement).offsetParent, line = (e: Element) => { const s = getComputedStyle(e); return s.outlineStyle + parseFloat(s.outlineWidth) }
      return { chosen: [...document.querySelectorAll('a[aria-current=page],[role=tab][aria-selected=true],button[aria-pressed=true]')].filter(shown).map(line), bare: [...document.querySelectorAll('button')].filter(e => shown(e) && e !== document.activeElement && line(e).startsWith('none')).map(e => e.outerHTML.slice(0, 90)) }
    })
    assert(chosen.length > 0, to); assert.deepEqual([...new Set(chosen)], ['solid3'], to); assert.deepEqual(bare, [], to); await p.context().close()
  }
})
test('[R117] a phone held sideways shows the whole page', { timeout: 120000 }, async () => {
  for (const [who, to] of [['cashier', '/staff/till'], ['warehouse', '/staff/dispatch'], ['manager', '/staff']] as const) {
    const p = await x.staff(who, 'ID', to, { viewport: { width: 640, height: 320 } }); await p.locator('main h1').first().waitFor()
    // What stays on screen while the page scrolls leaves more than half of the height to the page.
    const { wide, bars } = await p.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, bars: [...document.querySelectorAll('body *')].filter(e => /fixed|sticky/.test(getComputedStyle(e).position) && (e as HTMLElement).offsetWidth > innerWidth / 2).reduce((n, e) => n + (e as HTMLElement).offsetHeight, 0) }))
    assert(wide <= 0, `${to} is ${wide} px too wide`); assert(bars < 160, `${to}: ${bars} px of 320`); await p.context().close()
  }
})
test('[R117] every link, button and field on a phone is as large as a finger', { timeout: 120000 }, async () => {
  for (const [who, to] of [['buyer', '/staff/fragrances'], ['finance', '/staff/prices'], ['owner', '/staff/setup'], ['buyer', '/staff/partners'], ['cashier', '/staff/till']] as const) {
    const p = await x.staff(who, 'ID', to, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); await p.locator('main h1').first().waitFor(); await p.locator('main :is(table, form, button, li a)').first().waitFor()
    const small = await p.evaluate(() => [...document.querySelectorAll('a[href],button,summary,select,textarea,input:not([type=hidden])')].flatMap(e => {
      const box = (/checkbox|radio|file/.test((e as HTMLInputElement).type) && e.closest('label') || e).getBoundingClientRect()
      return box.width > 1 && !e.closest('.sr-only') && (box.width < 43.5 || box.height < 43.5) ? [`${Math.round(box.width)}x${Math.round(box.height)} ${e.outerHTML.slice(0, 90)}`] : []
    }))
    assert.deepEqual(small, [], to); await p.context().close()
  }
})
test('[R117] with wider letters, words and lines nothing leaves the screen or is cut off', { timeout: 120000 }, async () => {
  const roomy = '*{line-height:1.5!important;letter-spacing:.12em!important;word-spacing:.16em!important}p{margin-bottom:2em!important}'
  for (const [who, to] of [['manager', '/staff'], ['cashier', '/staff/till'], ['warehouse', '/staff/dispatch'], ['finance', '/staff/prices'], ['adviser', '/staff/visits']] as const) {
    const p = await x.staff(who, 'ID', to, { viewport: { width: 320, height: 700 }, bypassCSP: true }); await p.locator('main h1').first().waitFor(); await p.waitForLoadState('networkidle'); await p.addStyleTag({ content: roomy })
    const { spaced, wide, cut } = await p.evaluate(() => ({
      spaced: parseFloat(getComputedStyle(document.querySelector('main h1')!).letterSpacing), wide: document.documentElement.scrollWidth - innerWidth,
      cut: [...document.querySelectorAll<HTMLElement>('body *')].filter(e => { const s = getComputedStyle(e); return e.checkVisibility() && !e.closest('.sr-only') && [...e.childNodes].some(n => n.nodeType === 3 && n.nodeValue!.trim()) && (/hidden|clip/.test(s.overflowX) && e.scrollWidth > e.clientWidth + 1 || /hidden|clip/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) }).map(e => e.textContent!.slice(0, 40))
    }))
    assert(spaced > 1, 'the wider letters are really there'); assert(wide <= 0, `${to} is ${wide} px too wide`); assert.deepEqual(cut, [], to); await p.context().close()
  }
})
