import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {parseCSV,simulate,routes} from '../src/channels.mjs'
const fixture=readFileSync('fixtures/channel-orders.csv','utf8')
const [head,row]=fixture.split('\n')
function db(){
 const d=new DatabaseSync(':memory:');d.exec(readFileSync('fixtures/rehearsal.sql','utf8'));return d
}
function count(d){return d.prepare('SELECT COUNT(*) AS n FROM events').get().n}
test('route inventory',()=>assert.deepEqual([...new Set(parseCSV(fixture).map(x=>x.market))].sort(),['ID','MY']))
test('all eight channel routes',()=>assert.equal(Object.keys(routes).length,8))
test('leading zeroes',()=>assert.equal(parseCSV(fixture)[0].order,'0001'))
test('duplicate and replay',()=>{
 const d=db()
 assert.deepEqual(simulate(d,fixture),{accepted:8,duplicates:1})
 assert.deepEqual(simulate(d,fixture),{accepted:0,duplicates:9})
 assert.equal(count(d),8)
 assert.deepEqual(d.prepare('select free,held from balance order by market').all().map(x=>[x.free,x.held]),[[2,5],[1,3]])
})
for(const [a,b,err] of [['shopee-id','blibli-my','ROUTE'],['IDR','MYR','CURRENCY'],[',1,389000',',0,389000','NUMBER'],['389000','12.50','NUMBER'],['alpha','=SUM','IDENTIFIER'],['alpha','"alpha"','FORMAT'],['order','name','SCHEMA'],['alpha','alpha,more','IDENTIFIER']]){
 test('reject '+b,()=>assert.throws(()=>parseCSV(fixture.replace(a,b)),new RegExp(err)))
}
test('oversized file',()=>assert.throws(()=>parseCSV(head+'\n'+(row+'\n').repeat(251)),/SCHEMA/))
const csv=(...rows)=>[head,...rows].join('\n')
test('unmapped aborts earlier work',()=>{
 const d=db();assert.throws(()=>simulate(d,csv(row,row.replace('I1','UNKNOWN'))),/UNMAPPED/);assert.equal(count(d),0)
})
test('late changed payload never treated as a new receipt',()=>{
 const d=db();simulate(d,csv(row));assert.throws(()=>simulate(d,csv(row.replace('389000','390000'))),/CONFLICT/);assert.equal(count(d),1)
})
test('ambiguous storefront cannot reserve twice',()=>{
 const d=db(),a=fixture.split('\n')[3],b=fixture.split('\n')[5].replace('0003','0002')
 simulate(d,csv(a));assert.throws(()=>simulate(d,csv(b)),/CONFLICT/);assert.equal(count(d),1)
})
test('last unit and shortage',()=>{
 const d=db();simulate(d,csv(row.replace(',1,389000',',7,389000')))
 assert.throws(()=>simulate(d,csv(row.replace('0001','0002'))),/STOCK/)
 assert.equal(d.prepare("SELECT free FROM balance WHERE market='ID'").get().free,0);assert.equal(count(d),1)
})
test('batch rollback on insufficient inventory',()=>{
 const d=db();assert.throws(()=>simulate(d,csv(row,row.replace('0001','0002').replace(',1,389000',',7,389000'))),/STOCK/);assert.equal(count(d),0)
})
