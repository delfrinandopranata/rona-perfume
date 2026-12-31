import {createRequire} from 'node:module'
import {spawn} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {root} from './repo.mjs'

const require = createRequire(import.meta.url)
const {chromium} = require('playwright')
const axe = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8')

/** Uses BASE_URL when given, otherwise starts the repository's own local server. */
export async function serve() {
  if (process.env.BASE_URL) return {url: process.env.BASE_URL.replace(/\/$/, ''), stop() {}}
  const child = spawn(process.execPath, ['tools/serve.mjs'], {cwd: root, stdio: ['ignore', 'pipe', 'pipe']})
  const url = await new Promise((ok, no) => {
    let out = ''
    const timer = setTimeout(() => no(Error('server did not start: ' + out)), 20000)
    const see = b => {
      out += b
      const m = out.match(/http:\/\/127\.0\.0\.1:\d+/)
      if (m) { clearTimeout(timer); ok(m[0]) }
    }
    child.stdout.on('data', see); child.stderr.on('data', see)
    child.on('exit', code => { clearTimeout(timer); no(Error(`server exited ${code}: ${out}`)) })
  })
  return {url, stop: () => child.kill()}
}

export const launch = () => chromium.launch()

/** WCAG A and AA failures as short readable lines. */
export async function audit(page) {
  await page.evaluate(axe)
  const {violations} = await page.evaluate(() => axe.run(document, {runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']}))
  const found = violations.flatMap(v => v.nodes.map(n => ({id: v.id, target: n.target})))
  // A bar that stays in view covers whatever is just below it. What counts is the size once the target is in the middle of the screen.
  const covered = await page.evaluate(async list => {
    const at = scrollY, out = []
    for (const target of list) {
      const e = target.length === 1 && document.querySelector(target[0])
      if (!e) continue
      e.scrollIntoView({block: 'center', behavior: 'instant'})
      if (!(await axe.run(e, {runOnly: {type: 'rule', values: ['target-size']}})).violations.length) out.push(target.join(' '))
    }
    scrollTo({top: at, behavior: 'instant'}); return out
  }, found.filter(f => f.id === 'target-size').map(f => f.target))
  return found.filter(f => f.id !== 'target-size' || !covered.includes(f.target.join(' '))).map(f => `${f.id}: ${f.target.join(' ')}`)
}

export const overflow = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

/** Visible primary controls that sit outside the viewport horizontally or are smaller than the AA target size. */
export const unreachable = page => page.evaluate(() => [...document.querySelectorAll('button,a[href],input,select,textarea,[role=button]')].filter(e => {
  // A label is part of the target of its checkbox or radio button.
  const r = (/^(checkbox|radio)$/.test(e.type) && e.labels?.[0] || e).getBoundingClientRect()
  if (!r.width || !r.height || e.closest('[inert],[hidden]')) return false
  // Something inside a strip that scrolls sideways can be reached by swiping or by keyboard.
  for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth && p.getBoundingClientRect().right <= innerWidth + 1) return e.tagName !== 'A' && r.height < 24
  return r.left < -1 || r.right > innerWidth + 1 || (e.tagName !== 'A' && (r.width < 24 || r.height < 24))
}).map(e => e.outerHTML.slice(0, 120)))

/** Presses Tab n times and reports each stop, with whether a focus indicator is drawn. */
export async function tabStops(page, n) {
  const stops = []
  for (let i = 0; i < n; i++) {
    await page.keyboard.press('Tab')
    stops.push(await page.evaluate(() => {
      const e = document.activeElement, s = getComputedStyle(e)
      return {name: e.id || e.getAttribute('aria-label') || e.textContent.trim().slice(0, 40), tag: e.tagName, visible: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 || s.boxShadow !== 'none'}
    }))
  }
  return stops
}
