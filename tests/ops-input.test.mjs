import test from 'node:test'
import assert from 'node:assert/strict'
import {readScan,WedgeReader} from '../web/ops/scan.ts'
import {parseAmount,editAmount} from '../web/ops/money.ts'
import {denominations,countCash} from '../web/ops/cash.ts'
import {copy,copyKeys} from '../web/ops/copy.ts'
const type=(reader,text,start,gap)=>{let at=start;for(const c of text){reader.key(c,at);at+=gap}return reader.key('Enter',at)}

test('scan keeps leading zeroes and rejects a misread barcode',()=>{
 assert.deepEqual(readScan(' 0012345678905 '),{ok:true,code:'0012345678905',kind:'gtin'})
 assert.deepEqual(readScan('4006381333931'),{ok:true,code:'4006381333931',kind:'gtin'})
 assert.equal(readScan('4006381333932').reason,'CHECK_DIGIT')
 assert.deepEqual(readScan('LOT-007'),{ok:true,code:'LOT-007',kind:'internal'})
 assert.equal(readScan('  ').reason,'EMPTY')
 assert.equal(readScan('A<b>').reason,'CHARACTERS')
 assert.equal(readScan('9'.repeat(65)).reason,'LENGTH')
})
test('wedge reader separates a scanner from a person typing',()=>{
 const r=new WedgeReader()
 assert.equal(type(r,'4006381333931',0,8),'4006381333931')
 assert.equal(type(r,'4006',1000,200),null)
 assert.equal(type(r,'LOT-007',5000,8),'LOT-007')
 assert.equal(r.key('Enter',5100),null)
})
test('amounts follow the currency and refuse ambiguous text',()=>{
 for(const [text,cur,minor] of [['Rp389.000','IDR',389000],['389000','IDR',389000],['RM 1,234.50','MYR',123450],['119','MYR',11900]])
  assert.deepEqual(parseAmount(text,cur),{ok:true,minor})
 for(const [text,cur] of [['389,000','IDR'],['389.00','IDR'],['1.234','MYR'],['119,00','MYR'],['119.5','MYR'],['-5','MYR'],['1e3','IDR'],['RM119','IDR']])
  assert.equal(parseAmount(text,cur).reason,'FORMAT',text+' '+cur)
 assert.equal(parseAmount('9'.repeat(17),'IDR').reason,'RANGE')
 for(const cur of ['IDR','MYR'])for(const minor of [0,5,99,100,1000,123456,98765432])
  assert.deepEqual(parseAmount(editAmount(minor,cur),cur),{ok:true,minor})
})
test('cash count adds pieces and refuses unknown or fractional ones',()=>{
 assert.equal(countCash('IDR',{'note-1000':2,'coin-1000':3,'note-100000':1}),105000)
 assert.equal(countCash('MYR',{'note-5000':1,'coin-5':3}),5015)
 assert.throws(()=>countCash('MYR',{'note-100000':1}))
 assert.throws(()=>countCash('IDR',{'note-1000':1.5}))
 for(const set of Object.values(denominations))assert.equal(new Set(set.map(d=>d.id)).size,set.length)
})
test('every phrase exists in all three languages',()=>{
 for(const key of copyKeys)for(const lang of ['id','ms','en'])assert(copy(key,lang).trim(),key+' '+lang)
})
