import {catalog} from '../app/model.mjs'
const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',...extra}})
export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(req.method!=='GET')return reply({code:'READ_ONLY'},405,{allow:'GET'})
  if(url.pathname!=='/api/demo' || url.searchParams.size!==1)return reply({code:'NOT_FOUND'},404)
  const market=url.searchParams.get('market')
  if(!['ID','MY'].includes(market))return reply({code:'MARKET'},400)
  try {
   const {results}=await env.DB.prepare('SELECT sku,units FROM pilot_offer WHERE market=? ORDER BY sku LIMIT 7').bind(market).all()
   const ids=catalog.filter(x=>x[market]).map(x=>x.id)
   if(results.length!==ids.length||new Set(results.map(x=>x.sku)).size!==ids.length||results.some(x=>!ids.includes(x.sku)||!Number.isInteger(x.units)||x.units<0||x.units>50))throw Error()
   return reply({mode:'synthetic',market,stock:Object.fromEntries(results.map(x=>[x.sku,x.units]))})
  }catch{return reply({code:'UNAVAILABLE'},503)}
 }
}
