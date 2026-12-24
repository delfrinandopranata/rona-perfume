import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {catalog} from '../app/model.mjs'
class Element {
 constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value='';this.textContent=''}
 append(...args){this.children.push(...args)}
 replaceChildren(...children){this.children=children}
 setAttribute(name,v){this[name]=v}
 focus(){}
 get firstChild(){return this.children[0]}
 get lastChild(){return this.children.at(-1)}
 get valueAsNumber(){return Number(this.value)}
 showModal(){this.open=true}
 close(){this.open=false}
}
test('simulated studio walkthrough in three languages and two countries',async()=>{
 const els=Object.fromEntries([...readFileSync('app/index.html','utf8').matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element(m[1])]))
 const handlers={}
 globalThis.document={documentElement:{},getElementById:id=>els[id],createElement:tag=>new Element(tag)}
 globalThis.addEventListener=(name,f)=>{handlers[name]=f}
 globalThis.location={protocol:'http:'}
 globalThis.fetch=async url=>{
  const market=url.split('=')[1]
  return Response.json({mode:'synthetic',market,stock:Object.fromEntries(catalog.filter(p=>p[market]).map(p=>[p.id,2]))})
 }
 const tick=()=>new Promise(resolve=>setImmediate(resolve))
 await import('../app/studio.mjs');await tick()
 assert.equal(els.grid.children.length,6)
 els.grid.firstChild.lastChild.lastChild.onclick()
 assert.equal(els.lines.children.length,1)
 assert.equal(els.drawer.open,true);els.close.onclick()
 els.market.value='MY';els.market.onchange();await tick()
 assert.equal(els.grid.children.length,5);assert.equal(els.lines.children.length,0)
 els.lang.value='1';els.lang.onchange();assert.equal(document.documentElement.lang,'ms')
 els.lang.value='2';els.lang.onchange();assert.equal(els.bag.textContent,'Bag (0)')
 els.explore.onclick();assert.equal(els.grid.children.length,1)
 els.inputs.firstChild.lastChild.value=1;els.inputs.firstChild.lastChild.oninput();assert.equal(els.result.dataset.bad,'true')
 els.reset.onclick();assert.equal(els.result.dataset.bad,'false')
 els.market.value='ID';els.market.onchange();await tick();assert.equal(els.lines.children.length,1)
 handlers.offline();assert(els.grid.firstChild.lastChild.lastChild.disabled)
 els.clear.onclick();assert.equal(els.lines.children.length,0)
})
