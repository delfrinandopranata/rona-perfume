// The platform's command line tools explain themselves and refuse a wrong call before they do anything. The rules: docs/reference/command-line.md.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '../..'), run = (name: string, ...args: string[]) => spawnSync(process.execPath, [`platform/tools/${name}.ts`, ...args], { cwd: root, encoding: 'utf8', timeout: 60000 })
const version = JSON.parse(String(readFileSync(join(root, 'package.json')))).version
for (const name of ['archive', 'begin', 'contracts', 'dev', 'evidence', 'gate', 'load', 'owner', 'recovery', 'rehearse', 'share']) test(`${name} answers --help and --version, and refuses an unknown flag`, () => {
  const h = run(name, '--help'); assert.equal(h.status, 0, h.stderr); assert.match(h.stdout, /Examples[\s\S]*Usage[\s\S]*Flags[\s\S]*--version/)
  assert.equal(run(name, '--version').stdout.trim(), version)
  const bad = run(name, '--no-such-flag'); assert.equal(bad.status, 2); assert.equal(bad.stdout, ''); assert.match(bad.stderr, /There is no flag --no-such-flag/)
})
test('a missing or wrong word ends with 2 and says how the tool is called', () => {
  for (const [name, ...args] of [['archive'], ['archive', 'check'], ['archive', 'proof', 'many'], ['begin', 'https://example.com'], ['begin', 'example.com', 'ID', 'PT Contoh', 'Owner'], ['begin', 'https://example.com', 'SG', 'Contoh', 'Owner'], ['evidence'], ['load', 'many'], ['owner'], ['owner', 'start'], ['recovery'], ['recovery', 'export', 'only-one']]) {
    const r = run(name, ...args); assert.equal(r.status, 2, [name, ...args].join(' ')); assert.match(r.stderr, /Usage/); assert.equal(r.stdout, '')
  }
})
