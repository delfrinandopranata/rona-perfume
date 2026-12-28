// Checks the rules in CONTRIBUTING.md that a machine can check.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { cli, misuse } from './cli.ts'
import type { Tool } from './cli.ts'
import { current } from './roadmap.ts'

const root = join(import.meta.dirname, '..'), read = (f: string) => String(readFileSync(join(root, f)))
/** The pattern that semver.org gives for a version number. */
export const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
export const types = ['feat', 'fix', 'docs', 'test', 'refactor', 'perf', 'style', 'build', 'ci', 'chore', 'revert']
/** What is wrong with one commit message, or null. Merges and reverts written by Git pass. */
export function commit(message: string) {
  const [head, second] = message.split('\n'); if (/^(Merge |Revert ")/.test(head)) return null
  const m = /^([A-Za-z]+)(\([^()\s][^()]*\))?(!)?: \S/.exec(head)
  return !m ? 'does not start with a type, a colon and a space' : !types.includes(m[1].toLowerCase()) ? `has an unknown type, ${m[1]}` : second ? 'needs an empty line after the first one' : null
}
export function versions(pkg: string, lock: { version: string; packages: Record<string, { version?: string }> }, log: string) {
  const out: string[] = [], newest = /^## \[(\d[^\]]*)\]/m.exec(log)?.[1]
  if (!semver.test(pkg)) out.push(`package.json: ${pkg} is not a SemVer number`)
  if (lock.version !== pkg || lock.packages[''].version !== pkg) out.push(`package-lock.json: does not say ${pkg}`)
  if (newest !== pkg) out.push(`CHANGELOG.md: its newest version is ${newest ?? 'missing'}, not ${pkg}`)
  return out
}
/** The name GitHub gives a heading in a link. */
export const anchor = (h: string) => h.trim().replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replaceAll(' ', '-')
const anchors = (text: string) => { const seen = new Map<string, number>(); return new Set([...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} (.+)$/gm)].map(m => { const a = anchor(m[1]), n = seen.get(a) ?? 0; seen.set(a, n + 1); return n ? `${a}-${n}` : a })) }
const targets = (text: string) => [...text.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '').matchAll(/\]\(([^)\s]+)\)/g)].map(m => m[1])
/** Links inside the repository that lead nowhere. */
export function links(files: string[]) {
  return files.flatMap(f => targets(read(f)).filter(t => !/^[a-z]+:/i.test(t)).flatMap(t => {
    const [path, hash] = t.split('#'), to = path ? normalize(join(dirname(f), path)) : f
    return !existsSync(join(root, to)) ? [`${f}: ${t} does not exist`] : hash && to.endsWith('.md') && !anchors(read(to)).has(hash) ? [`${f}: ${t} names no heading`] : []
  }))
}
/** Every page in docs/ has its place in the index, so a new one is not lost. The module briefs share one line. */
export const lost = (files: string[]) => { const known = new Set(targets(read('docs/README.md')).map(t => normalize(join('docs', t.split('#')[0])))); return files.filter(f => f.startsWith('docs/') && f !== 'docs/README.md' && !f.startsWith('docs/modules/') && !known.has(f)).map(f => `docs/README.md: does not list ${f}`) }
export const pages = () => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '*.md'], { cwd: root, encoding: 'utf8' }).split('\n').filter(f => f && existsSync(join(root, f)))
export function problems() {
  const files = pages()
  return [...versions(JSON.parse(read('package.json')).version, JSON.parse(read('package-lock.json')), read('CHANGELOG.md')), ...links(files), ...lost(files), ...(read('ROADMAP.md') === current() ? [] : ['ROADMAP.md: is older than specs/status.json. Run npm run roadmap'])]
}
if (import.meta.main) {
  const tool: Tool = {
    about: 'Checks version number, changelog, links, docs index and roadmap. With --commits it checks commit messages instead.',
    examples: ['npm run standards', 'npm run standards -- --commits origin/build/platform..HEAD'], usage: ['node tools/standards.ts [--commits <range>] [--json]'],
    flags: { commits: { type: 'string', help: 'Check the messages of these commits' }, json: { type: 'boolean', help: 'Answer as JSON: { ok, problems }' } }
  }
  const { values } = cli(tool), range = values.commits as string | undefined; let found: string[]
  if (range === undefined) found = problems()
  else {
    if (range.startsWith('-')) misuse(tool, `${range} is not a range of commits.`)
    let log = ''; try { log = execFileSync('git', ['log', '--format=%h%x00%B%x01', range, '--'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64e6 }) } catch { misuse(tool, `Git knows no commits ${range}.`) }
    found = log.split('\x01').map(x => x.trim()).filter(Boolean).flatMap(x => { const [id, text] = x.split('\0'), bad = commit(text.trim()); return bad ? [`${id} ${bad}: ${text.split('\n')[0]}`] : [] })
  }
  console.log(values.json ? JSON.stringify({ ok: !found.length, problems: found }) : found.length ? found.map(x => '✗ ' + x).join('\n') : '✓ Everything follows the standards'); process.exit(found.length ? 1 : 0)
}
