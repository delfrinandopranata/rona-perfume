import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import worker from '../src/worker.mjs'
import {check} from '../tools/budget.mjs'
import {total,allocation,quoteCredit,format} from '../app/model.mjs'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('migrations/0001_catalog.sql','utf8'))
const env={DB:{prepare:sql=>({bind:(...args)=>({all:async()=>({results:db.prepare(sql).all(...args)})})})}}
const get=(path,method='GET',e=env)=>worker.fetch(new Request('https://example.invalid/api/'+path,{method}),e)
for(const [market,count] of [['ID',6],['MY',5]])test('API '+market,async()=>{
 const resp=await get('demo?market='+market)
 assert.equal(resp.status,200);assert.equal(resp.headers.get('cache-control'),'no-store')
 const data=await resp.json();assert.equal(data.mode,'synthetic')
 assert.equal(Object.keys(data.stock).length,count);assert.equal(data.market,market)
})
for(const [path,method,code] of [['demo?market=US','GET',400],['demo?market=ID&market=MY','GET',404],['orders','GET',404],['demo?market=MY','POST',405]]){
 test('guard '+path+method,async()=>assert.equal((await get(path,method)).status,code))
}
test('missing binding fails closed',async()=>assert.equal((await get('demo?market=ID','GET',{})).status,503))
test('quarantine unexpected DB contents',async()=>{
 const fake={DB:{prepare:()=>({bind:()=>({all:async()=>({results:[{sku:'private',units:5}]})})})}}
 const resp=await get('demo?market=ID','GET',fake)
 assert.equal(resp.status,503);assert(!(await resp.text()).includes('private'))
})
test('no implicit FX',()=>{assert.equal(total([{id:'S01',qty:2}],'ID'),778000);assert.equal(total([{id:'S01',qty:2}],'MY'),23800)})
test('unlisted price',()=>assert.throws(()=>total([{id:'P02',qty:1}],'MY')))
test('no fractional bottle',()=>assert.throws(()=>total([{id:'S01',qty:.5}],'ID')))
test('no duplicate cart line',()=>assert.throws(()=>total([{id:'S01',qty:1},{id:'S01',qty:1}],'MY')))
test('sen display',()=>assert.match(format(12999,'MY',2),/129.99/))
test('allocate last safe unit',()=>assert.deepEqual(allocation(10,2,[5,2,1]),{remaining:0,allowed:true}))
test('overcommit',()=>assert.equal(allocation(10,2,[5,3,1]).allowed,false))
test('bad quantity',()=>assert.throws(()=>allocation(10,1,[-2])))
const credit={origin:'ID',market:'ID',sku:'S01',value:99000,expires:100,now:99,used:false}
test('qualifying discovery purchase',()=>assert.equal(quoteCredit(credit),99000))
for(const change of [{used:true},{sku:'P01'},{sku:'D01'},{now:100},{market:'MY'}])test('credit guard '+JSON.stringify(change),()=>assert.equal(quoteCredit({...credit,...change}),0))
const c=JSON.parse(readFileSync('specs/cloudflare.json'))
for(const [v,action] of [[0,'NORMAL'],[60000,'REVIEW'],[75000,'PAUSE_BULK'],[90000,'PRESERVE'],[100000,'BLOCK']]){
 test(action,()=>assert.equal(check({...c.example,requests:v}).action,action))
}
test('unmeasured usage',()=>assert.throws(()=>check({})))
test('heavy profile exceeds Free',()=>assert.equal(check(c.heavy).action,'BLOCK'))
