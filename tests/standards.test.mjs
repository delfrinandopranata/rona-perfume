// The standards in CONTRIBUTING.md: version numbers, commit messages, links, docs index, roadmap and command line tools.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {anchor,commit,problems,semver,versions} from '../tools/standards.ts'
import {near} from '../tools/cli.ts'
import {roadmap} from '../tools/roadmap.ts'

const run=(file,...args)=>spawnSync(process.execPath,[file,...args],{encoding:'utf8',timeout:60000})
const version=JSON.parse(readFileSync('package.json','utf8')).version

test('version, changelog, links, docs index and roadmap follow the standards',()=>assert.deepEqual(problems(),[]))
test('only SemVer numbers pass',()=>{
 for(const v of ['0.1.0','1.0.0-alpha.1','0.27.0+8053b97'])assert(semver.test(v),v)
 for(const v of ['1.0','v1.0.0','01.0.0','1.0.0-01',''])assert(!semver.test(v),v)
 const lock=v=>({version:v,packages:{'':{version:v}}})
 assert.deepEqual(versions('0.2.0',lock('0.2.0'),'## [Unreleased]\n\n## [0.2.0] - 2026-12-28\n'),[])
 assert.equal(versions('0.3.0',lock('0.2.0'),'## [0.2.0]').length,2)
})
test('commit messages take the Conventional Commits form',()=>{
 for(const m of ['feat: sell','fix(shop): keep the bag','feat(api)!: rename a field\n\nBREAKING CHANGE: x','Merge pull request #1','docs: a\n\nbody'])assert.equal(commit(m),null,m)
 for(const m of ['Sell more','feat:sell','feat : sell','wip: sell','fix: a\nbody'])assert(commit(m),m)
})
test('a heading gets the name that GitHub gives it',()=>{
 assert.equal(anchor('Research memo · 25 December 2026'),'research-memo--25-december-2026')
 assert.equal(anchor('Room on the free plan'),'room-on-the-free-plan')
})
test('the roadmap puts each state in its stage and counts every item once',()=>{
 const items=['verified','building','blocked','specified'].map((s,i)=>({id:'R00'+i,module:'M01',title:s})),status=Object.fromEntries(items.map(i=>[i.id,{state:i.title,blocker:''}]))
 const text=roadmap(items,[{id:'M01',title:'One'}],status),part=n=>text.split(`## ${n}\n`)[1].split('\n## ')[0]
 for(const [n,s] of [['Shipped','verified'],['Up next','building'],['Paused','blocked'],['Exploring','specified']]){assert(part(n).includes(s),n);assert(part(n).includes('1 of 4'),n)}
})
test('every command line tool explains itself, and refuses what it does not know',()=>{
 for(const f of ['tools/budget.mjs','tools/check.mjs','tools/configure.mjs','tools/rehearse.mjs','tools/serve.mjs','tools/roadmap.ts','tools/standards.ts']){
  const h=run(f,'--help');assert.equal(h.status,0,f);assert.match(h.stdout,/Examples[\s\S]*Usage[\s\S]*Flags[\s\S]*--version/,f);assert.equal(h.stderr,'',f)
  assert.equal(run(f,'-h').stdout,h.stdout,f);assert.equal(run(f,'--version').stdout.trim(),version,f)
  const bad=run(f,'--hepl');assert.equal(bad.status,2,f);assert.equal(bad.stdout,'',f);assert.match(bad.stderr,/There is no flag --hepl\. Did you mean --help\?/,f)
 }
 assert.equal(near('xyz',['json']),undefined)
})
test('machine-readable answers are JSON and nothing else',()=>{
 assert.equal(JSON.parse(run('tools/budget.mjs','--json').stdout).example.action,'NORMAL')
 assert.deepEqual(JSON.parse(run('tools/standards.ts','--json').stdout),{ok:true,problems:[]})
})
test('a wrong call ends with 2, before anything is written',()=>{
 assert.equal(run('tools/configure.mjs').status,2);assert.equal(run('tools/configure.mjs','not-an-id').status,2)
 assert.equal(run('tools/rehearse.mjs','a','b').status,2);assert.equal(run('tools/standards.ts','--commits').status,2);assert.equal(run('tools/standards.ts','--commits','no-such-range').status,2)
})
