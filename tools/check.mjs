import {readFileSync,existsSync} from 'node:fs'
import assert from 'node:assert/strict'
import {cli} from './cli.ts'
cli({about:'Checks that modules, requirements, status and the free-plan configuration agree.',examples:['npm run check'],usage:['node tools/check.mjs']})
const read=p=>readFileSync(p,'utf8')
const get=name=>JSON.parse(read('specs/'+name+'.json'))
const mods=get('modules'),tasks=get('requirements'),status=get('status')
assert.equal(mods.length,30)
assert.equal(tasks.length,120)
assert.equal(new Set(tasks.map(x=>x.id)).size,120)
assert.deepEqual(Object.keys(status).sort(),tasks.map(x=>x.id).sort())
let passed=0
for(const [i,m] of mods.entries()){
 assert.equal(m.id,'M'+String(i+1).padStart(2,'0'))
 assert(m.depends.every(k=>mods.slice(0,i).some(y=>y.id===k&&y.wave<=m.wave)))
 const body=read('docs/modules/'+m.id+'.md')
 const sub=tasks.filter(r=>r.module===m.id)
 assert.equal(sub.length,4)
 for(const item of sub){
  for(const str of [item.id,item.title,item.build,item.accept])assert(body.includes(str),item.id)
  const s=status[item.id]
  assert(['specified','building','blocked','failed','verified'].includes(s.state))
  if(s.state==='blocked')assert(s.blocker.trim())
  if(s.state==='verified'){
   assert(s.evidence.length>0)
   for(const k of ['revision','test','expected','observed','market','reviewer','date'])assert(s.evidence.at(-1)[k]?.trim())
   passed++
  }
 }
}
const c=JSON.parse(read('wrangler.example.jsonc')),policy=get('cloudflare')
assert.equal(c.assets.directory,'./app')
assert.deepEqual(c.assets.run_worker_first,['/api/*'])
assert.equal(c.d1_databases.length,1)
assert.equal(c.d1_databases[0].binding,'DB')
assert.equal(c.main,'src/worker.mjs')
assert.equal(policy.spend_ceiling_usd,0)
assert.equal(policy.workers_plan,'free')
assert(!policy.publish_real_orders&&!policy.outbound_vendor_calls)
assert.deepEqual(Object.keys(c).sort(),['assets','compatibility_date','d1_databases','main','name','preview_urls','workers_dev'])
assert(!existsSync('app/.env'))
for(const icon of JSON.parse(read('app/manifest.webmanifest')).icons)assert(existsSync('app/'+icon.src))
console.log('Scope OK. '+passed+' of 120 product requirements verified. Billing and vendor entitlements require separate evidence.')
