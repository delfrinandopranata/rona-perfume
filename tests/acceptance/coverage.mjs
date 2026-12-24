// Runs the server tests and reports each of the independent checks. A check without a passing test is never shown as passed.
import { spawnSync } from 'node:child_process'
import { readdirSync, writeFileSync } from 'node:fs'
import { all } from './checks.mjs'
const at = import.meta.dirname, list = d => readdirSync(`${at}/${d}`).filter(f => /\.test\.(ts|mjs)$/.test(f)).map(f => `${at}/${d}/${f}`)
const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...process.argv.slice(2).length ? process.argv.slice(2).flatMap(list) : ['server', 'platform', 'screens'].flatMap(list)], { encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, NODE_TEST_CONTEXT: undefined } })
const state = new Map(all.map(c => [c.id, { passed: 0, failed: [], pending: '' }]))
for (const m of run.stdout.matchAll(/^\s*(not ok|ok) \d+ - \[([^\]]+)\] (.*)$/gm)) for (const id of m[2].split(' ')) {
  const s = state.get(id); if (!s) continue
  const todo = / # TODO/.test(m[3]); if (todo) s.pending = m[3].replace(/ # TODO.*/, '').replace(/^pending: /, ''); else if (m[1] === 'ok') s.passed++; else s.failed.push(m[3])
}
const verdict = s => s.failed.length ? 'fail' : s.pending || !s.passed ? 'pending' : 'pass', rows = all.map(c => ({ ...c, ...state.get(c.id), verdict: verdict(state.get(c.id)) }))
const n = v => rows.filter(r => r.verdict === v).length, rev = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', cwd: at }).stdout.trim()
const text = `# Independent acceptance results

Revision ${rev}, ${new Date().toISOString().slice(0, 10)}. Synthetic data on a local D1 engine. No live seller, payment or carrier was contacted.

✅ ${n('pass')} pass · ❌ ${n('fail')} fail · ⏳ ${n('pending')} pending, out of ${rows.length} checks

| | Check | Expected | Note |
|---|---|---|---|
${rows.map(r => `| ${{ pass: '✅', fail: '❌', pending: '⏳' }[r.verdict]} | ${r.id} | ${(r.expect ?? r.text ?? '').replaceAll('|', '/')} | ${(r.failed.join('; ') || (r.verdict === 'pending' ? r.pending || 'No test yet' : '')).replaceAll('|', '/')} |`).join('\n')}
`
writeFileSync(at + '/RESULTS.md', text); console.log(text.split('\n')[4])
console.log(rows.filter(r => r.verdict !== 'pass').map(r => `${r.verdict} ${r.id} ${r.failed.join('; ') || r.pending || 'no test'}`).join('\n'))
