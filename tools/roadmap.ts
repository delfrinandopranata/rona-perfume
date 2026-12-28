// Writes ROADMAP.md from specs/, laid out like GitHub's public roadmap (https://github.com/github/roadmap).
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli } from './cli.ts'

interface Item { id: string; module: string; title: string }
type Status = Record<string, { state: string; blocker: string }>
const at = (p: string) => join(import.meta.dirname, '..', p), read = <T>(name: string) => JSON.parse(String(readFileSync(at(`specs/${name}.json`)))) as T
const stages = [
  ['Up next', 'Built and tested on made-up data. One step outside the software is left.'],
  ['Exploring', 'Under consideration or in design. No time is set.'],
  ['Shipped', 'Delivered. The [changelog](CHANGELOG.md) says what changed in each version.'],
  ['Paused', 'On hold until something outside the project arrives.']
] as const
const stage = (s: Status[string]) => s.state === 'verified' ? 'Shipped' : s.state === 'blocked' ? 'Paused' : s.state === 'specified' ? 'Exploring' : 'Up next'
/** The whole page. It holds no date and no revision, so it changes only when a requirement changes its state. */
export function roadmap(items: Item[], modules: { id: string; title: string }[], status: Status) {
  const name = new Map(modules.map(m => [m.id, m.title])), of = (s: string) => items.filter(i => stage(status[i.id]) === s), link = (m: string) => `[${name.get(m)}](docs/modules/${m}.md)`
  const waiting = (list: Item[]) => {
    const why = new Map<string, Item[]>(); for (const i of list) { const k = status[i.id].blocker.trim() || 'Work on the software goes on.'; why.set(k, [...why.get(k) ?? [], i]) }
    return ['| Items | What is left |', '|---|---|', ...[...why].map(([k, l]) => `| ${l.map(i => `${i.id} ${i.title}`).join('<br>')} | ${k.replaceAll('docs/commerce/SELLER_ACCESS.md', '[the seller access guide](docs/commerce/SELLER_ACCESS.md)')} |`)]
  }
  const shipped = (list: Item[]) => ['| Area | Items |', '|---|---|', ...modules.flatMap(m => { const l = list.filter(i => i.module === m.id); return l.length ? [`| ${link(m.id)} | ${l.map(i => `${i.id} ${i.title}`).join('<br>')} |`] : [] })]
  return [
    '# Rona public roadmap', '', '<!-- Written by `npm run roadmap` from specs/status.json. Do not edit by hand. -->', '',
    'What Rona can do, what comes next and what it waits for. The layout follows [GitHub’s public roadmap](https://github.com/github/roadmap).', '',
    '## Guide to the roadmap', '', `Every item is one of the ${items.length} requirements in [the delivery register](docs/build/BACKLOG.md). It stands in one stage:`, '', ...stages.map(([k, v]) => `- **${k}:** ${v}`), '',
    '### Release phases', '', '- **Preview:** works on the public test site with made-up products, people and money. Nothing can be bought.', '- **General availability:** a real company sells with it.', '', 'Every item is in preview today. None is generally available.', '',
    ...stages.flatMap(([k]) => { const l = of(k); return [`## ${k}`, '', `${l.length} of ${items.length} items.`, '', ...(l.length ? [...(k === 'Shipped' ? shipped(l) : waiting(l)), ''] : [])] }),
    '## Feedback', '', 'Open an [issue](https://github.com/delfrinandopranata/rona-perfume/issues) and name the item, for example R011. Leave out personal data, because issues are public.', '',
    '## Disclaimer', '', 'This roadmap describes plans, not promises. Items and their order can change without notice, and no date is given for any of them. Do not base a purchase on it.', ''
  ].join('\n')
}
export const current = () => roadmap(read('requirements'), read('modules'), read('status'))
export const writeRoadmap = () => writeFileSync(at('ROADMAP.md'), current())
if (import.meta.main) {
  cli({ about: 'Writes ROADMAP.md from specs/status.json.', examples: ['npm run roadmap'], usage: ['node tools/roadmap.ts'] })
  writeRoadmap(); console.log('✓ Wrote ROADMAP.md')
}
