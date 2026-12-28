// Turns test runs into specs/status.json. Usage: node platform/tools/evidence.ts <spec-reporter log>...
// A requirement is verified only when every independent check for it passed in these logs and nothing outside the software is still owed.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli } from '../../tools/cli.ts'
import { writeRoadmap } from '../../tools/roadmap.ts'

const { words: logs } = cli({
  about: 'Turns the logs of test runs into specs/status.json, and writes ROADMAP.md from it.',
  examples: ['node platform/tools/evidence.ts server.log browser.log'], usage: ['node platform/tools/evidence.ts <spec-reporter log>...'], words: [1, 100],
  notes: ['It notes the checked-out revision, so check out the one that was tested.']
})
const root = join(import.meta.dirname, '../..'), file = join(root, 'specs/status.json')
/** What tests on made-up data cannot settle: a person, a licence, a seller account or a real device has to. */
const owed: Record<string, string> = {
  R011: 'A person has to repeat checkout with a screen reader. Next: test the storefront with VoiceOver on an iPhone and TalkBack on an Android phone.',
  R029: 'No real BPOM notification has been entered. Next: the regulatory owner files each product dossier with its notification number.',
  R030: 'No real NPRA notification has been entered. Next: the Malaysian notification holder files each product dossier.',
  R043: 'No tax adviser has approved the rates. Next: finance enters each rule with the written advice as evidence.',
  R044: 'Marketplace and payment fees are samples. Next: finance enters the fees from the signed agreements.',
  R055: 'Not tried on a receipt printer. Next: print one sale and one exchange on the store printer.',
  R057: 'No merchant account is connected. Next: finance enters the QRIS, DuitNow and bank details from the signed agreements.',
  R060: 'No real provider report has been reconciled. Next: import the first provider report after the merchant accounts open.',
  R061: 'No carrier has confirmed that it accepts perfume. Next: get written acceptance for each lane and enter it as evidence.',
  R103: 'No refill has been made at a counter. Next: one supervised refill with the measuring equipment in the store.',
  R110: 'No tax portal has accepted an export. Next: finance checks the CoreTax and MyInvois templates against the current official ones.',
  R118: 'No new member of staff has done the practice. Next: one cashier in each country completes it without help.'
}
const vendor = 'Tested with made-up vendor answers only. Next: the owner opens seller API access with docs/commerce/SELLER_ACCESS.md and runs the connection test, starting in read mode.'
for (const id of ['R065', 'R067', 'R068', 'R070', 'R071', 'R072', 'R074', 'R075', 'R076', 'R078', 'R079', 'R080', 'R082', 'R083', 'R084', 'R085', 'R086', 'R087']) owed[id] = vendor
interface Test { ids: string[]; name: string; ok: boolean; todo: boolean }
const tests: Test[] = []
for (const f of logs) {
  const text = String(readFileSync(f)); for (const m of text.split('failing tests:')[0].matchAll(/^\s*(✔|✖|⚠|﹣) (.+?) \(\d[\d.]*ms\)(.*)$/gm)) {
    const ids = [...m[2].matchAll(/\bR(\d{3})(\.\d)?\b/g)].map(x => x[0]); if (ids.length) tests.push({ ids, name: m[2].replace(/^\[[^\]]+\] /, ''), ok: m[1] === '✔' && !/# /.test(m[3]), todo: m[1] !== '✖' && /# /.test(m[3]) })
  }
}
const { all } = await import(join(root, 'tests/acceptance/checks.mjs')) as { all: { id: string }[] }
const status = JSON.parse(String(readFileSync(file))) as Record<string, { state: string; evidence: Record<string, string>[]; blocker: string }>
const revision = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(), date = new Date().toISOString().slice(0, 10), accept = Object.fromEntries((JSON.parse(String(readFileSync(join(root, 'specs/requirements.json')))) as { id: string; accept: string }[]).map(r => [r.id, r.accept]))
for (const [id, s] of Object.entries(status)) {
  const checks = all.map(c => c.id).filter(c => c.startsWith(id + '.')), mine = tests.filter(t => t.ids.some(x => x.slice(0, 4) === id)), failed = mine.filter(t => !t.ok && !t.todo), passed = mine.filter(t => t.ok)
  const open = checks.filter(c => !tests.some(t => t.ids.includes(c) && t.ok) || tests.some(t => t.ids.includes(c) && !t.ok))
  if (mine.length) s.evidence = [{ revision, test: [...new Set(passed.map(t => t.name))].slice(0, 8).join('; ') || 'none passed', expected: accept[id], observed: `${passed.length} tests passed, ${failed.length} failed. Independent checks passed: ${checks.length - open.length} of ${checks.length}${open.length ? ` (open: ${open.join(', ')})` : ''}. Made-up data only.`, market: 'ID and MY, synthetic', reviewer: 'Independent acceptance tests, written from the requirements by a separate Claude session', date }]
  if (s.state === 'blocked') continue
  s.state = failed.length ? 'failed' : !passed.length ? 'specified' : open.length || owed[id] || s.blocker && !owed[id] ? 'building' : 'verified'
  if (owed[id]) s.blocker = owed[id]
}
writeFileSync(file, JSON.stringify(status, null, 2) + '\n'); writeRoadmap()
const n: Record<string, string[]> = {}; for (const [id, s] of Object.entries(status)) (n[s.state] ??= []).push(id); for (const [k, v] of Object.entries(n)) console.log(`${k} ${v.length}${k === 'verified' ? '' : ': ' + v.join(' ')}`)
