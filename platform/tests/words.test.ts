// R010: every word exists in three languages, and no two screens fight over one key.
import assert from 'node:assert/strict'
import { readdirSync, existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { registry } from '../server/bus.ts'
import '../server/index.ts'

const staff = join(import.meta.dirname, '../web/src/staff'), packs: [string, Record<string, string[]>][] = [['refusals', (await import(join(staff, 'refusals.ts'))).refusals]]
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
test('every reason a record check can refuse with has a sentence', async () => {
  const all = Object.assign({}, ...packs.map(p => p[1])), shared = readFileSync(join(staff, '../words.ts'), 'utf8'), text = readFileSync(join(import.meta.dirname, '../server/kinds.ts'), 'utf8'), codes = new Set([...text.matchAll(/[?:]\s*'([A-Z][A-Z_]{4,})'/g)].map(m => m[1]))
  assert.ok(codes.size >= 20); assert.deepEqual([...codes].filter(c => !(('err.' + c) in all) && !shared.includes(`'err.${c}':`)), [])
})
test('R010 every word a screen asks for by name exists', () => {
  const all = Object.assign({}, ...packs.map(p => p[1])), web = join(staff, '..'), files = (readdirSync(web, { recursive: true }) as string[]).filter(f => /\.tsx?$/.test(f)).map(f => [f, readFileSync(join(web, f), 'utf8')]), shared = files.find(([f]) => f === 'words.ts')![1], lone = new Set([...shared.matchAll(/(?:^|[\s{,])'?([\w.]+)'?: \[/gm)].map(m => m[1]))
  assert.deepEqual(files.flatMap(([f, text]) => [...text.matchAll(/(?<![\w.])t\('([\w.]+)'[,)]/g)].map(m => m[1]).filter(k => !(k in all) && !lone.has(k)).map(k => `${f} ${k}`)).filter(x => !x.startsWith('lib/lang.ts')), [])
})
test('Every kind of journal entry the server writes has a name in three languages', () => {
  const dir = join(import.meta.dirname, '../server'), files = [dir, join(dir, 'commands')].flatMap(d => readdirSync(d).filter(f => f.endsWith('.ts')).map(f => join(d, f))), all = Object.assign({}, ...packs.map(p => p[1]))
  const kinds = new Set(files.flatMap(f => [...readFileSync(f, 'utf8').matchAll(/\bpost\(c, (?:[^'`]|'Asia[^']*'|'ID')*?['`]([a-z]+):/g)].map(m => m[1]))); assert.ok(kinds.size > 15, String([...kinds])); assert.deepEqual([...kinds].filter(k => !(('rf.' + k) in all)), ['adjust'], 'a correction keeps the words its author wrote')
})
