// R010: every word exists in three languages, and no two screens fight over one key.
import assert from 'node:assert/strict'
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { registry } from '../server/bus.ts'
import '../server/index.ts'
import { refusals } from '../web/src/staff/refusals.ts'

const staff = join(import.meta.dirname, '../web/src/staff'), packs: [string, Record<string, string[]>][] = [['refusals', refusals as any]]
for (const area of readdirSync(staff)) { const f = join(staff, area, 'lang.ts'); if (existsSync(f)) packs.push([area, (await import(f)).words]) }
test('R010 every staff word has Indonesian, Malay and English', () => {
  const bad = packs.flatMap(([area, p]) => Object.entries(p).filter(([, v]) => v.length !== 3 || v.some(x => !x?.trim())).map(([k]) => `${area} ${k}`)); assert.deepEqual(bad, [])
  const holes = packs.flatMap(([area, p]) => Object.entries(p).filter(([, v]) => new Set(v.map(x => (x.match(/\{\w+\}/g) ?? []).sort().join())).size > 1).map(([k]) => `${area} ${k}`)); assert.deepEqual(holes, [], 'a value is missing in one language')
})
test('R010 one key means one thing', () => {
  const seen = new Map<string, [string, string]>(), bad: string[] = []
  for (const [area, p] of packs) for (const [k, v] of Object.entries(p)) { const was = seen.get(k); if (was && was[1] !== v.join('|')) bad.push(`${k}: ${was[0]} and ${area}`); seen.set(k, [area, v.join('|')]) }
  assert.deepEqual(bad, [])
})
test('Every command has a name people can read', () => { const all = Object.assign({}, ...packs.map(p => p[1])); assert.deepEqual(Object.keys(registry).filter(op => !(('op.' + op) in all) && !(('did.' + op) in all)), []) })
