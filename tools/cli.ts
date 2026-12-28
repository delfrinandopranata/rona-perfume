// One way in for every command line tool of Rona, after the Command Line Interface Guidelines (https://clig.dev).
// The rules and the list of tools are in docs/reference/command-line.md.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import type { ParseArgsConfig } from 'node:util'

type Flags = NonNullable<ParseArgsConfig['options']>
export interface Tool {
  /** One sentence: what the tool does. */
  about: string
  /** How it is called, one line for each form. */
  usage: string[]
  examples: string[]
  /** Flags beside --help and --version, each with its line of help. */
  flags?: Record<string, Flags[string] & { help: string }>
  /** Longer notes, shown last. */
  notes?: string[]
  /** How many words may stand beside the flags. */
  words?: [min: number, max: number]
}
const own: Record<string, Flags[string] & { help: string }> = { help: { type: 'boolean', short: 'h', help: 'Show this help' }, version: { type: 'boolean', help: 'Show the version of Rona' } }
export const version = () => (JSON.parse(String(readFileSync(join(import.meta.dirname, '../package.json')))) as { version: string }).version
export function help(t: Tool) {
  const flags = Object.entries({ ...t.flags, ...own }).map(([k, f]) => [`${f.short ? `-${f.short}, ` : ''}--${k}${f.type === 'string' ? ' <value>' : ''}`, f.help]), wide = Math.max(...flags.map(f => f[0].length)), part = (name: string, lines: string[]) => lines.length ? ['', name, ...lines.map(l => '  ' + l)] : []
  return [t.about, ...part('Examples', t.examples), ...part('Usage', t.usage), ...part('Flags', flags.map(([a, b]) => `${a.padEnd(wide)}  ${b}`)), ...part('Notes', t.notes ?? []), '', 'More: docs/reference/command-line.md'].join('\n')
}
/** The known word that is closest to a mistyped one, or nothing when none is close. */
export function near(word: string, known: string[]) {
  const far = (a: string, b: string) => { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + +(a[i - 1] !== b[j - 1]))); row = next } return row[b.length] }
  return known.map(k => ({ k, n: far(word, k) })).filter(x => x.n <= 2).sort((a, b) => a.n - b.n)[0]?.k
}
/** Ends the tool with code 2, the answer to a call that can't be understood. The reason goes to the error stream. */
export function misuse(t: Tool, why: string): never { console.error(`✗ ${why}\n\nUsage\n${t.usage.map(l => '  ' + l).join('\n')}\n\nAdd --help for examples and flags.`); process.exit(2) }
/** Reads the call. Answers --help and --version itself, and refuses a flag or a number of words that the tool does not know. */
export function cli(t: Tool, argv = process.argv.slice(2)) {
  const flags = { ...t.flags, ...own }, { tokens } = parseArgs({ args: argv, options: flags, strict: false, allowPositionals: true, tokens: true }), values: Record<string, string | boolean | undefined> = {}, words: string[] = []
  // Help wins over every mistake beside it.
  if (tokens.some(x => x.kind === 'option' && x.name === 'help')) { console.log(help(t)); process.exit(0) }
  if (tokens.some(x => x.kind === 'option' && x.name === 'version')) { console.log(version()); process.exit(0) }
  for (const x of tokens) {
    if (x.kind === 'positional') words.push(x.value)
    if (x.kind !== 'option') continue
    const f = Object.hasOwn(flags, x.name) ? flags[x.name] : undefined
    if (!f) { const like = near(x.name, Object.keys(flags)); misuse(t, `There is no flag ${x.rawName}.${like ? ` Did you mean --${like}?` : ''}`) }
    if (f.type === 'string' && !x.value) misuse(t, `${x.rawName} needs a value.`)
    if (f.type === 'boolean' && x.value !== undefined) misuse(t, `${x.rawName} takes no value.`)
    values[x.name] = f.type === 'string' ? x.value : true
  }
  const [min, max] = t.words ?? [0, 0]
  if (words.length < min) misuse(t, 'Something is missing.')
  if (words.length > max) misuse(t, max ? `Too much was given: ${words.slice(max).join(' ')}` : `Nothing but flags is expected, not: ${words.join(' ')}`)
  return { values, words }
}
/** A whole number from the call, or a refusal that names it. */
export function whole(t: Tool, name: string, text: string | undefined, or: number) { if (text === undefined) return or; if (!/^\d+$/.test(text)) misuse(t, `${name} has to be a whole number, not ${text}.`); return Number(text) }
