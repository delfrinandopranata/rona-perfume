// Canonical Rona adapter boundary. No vendor endpoint, credentials or remote I/O.
export const routes={
 'shopee-id':['ID','shopee','shopee'],'shopee-my':['MY','shopee','shopee'],
 'lazada-id':['ID','lazada','lazada'],'lazada-my':['MY','lazada','lazada'],
 'tokopedia-id':['ID','tt-id','tokopedia'],'tiktok-id':['ID','tt-id','tiktok'],
 'tiktok-my':['MY','tt-my','tiktok'],'blibli-id':['ID','blibli','blibli']
}
const columns='route,shop,order,line,listing,units,unit_amount,currency'
const safeId=x=>/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(x)
function number(x,max){
 if(!/^[1-9][0-9]{0,10}$/.test(x)||Number(x)>max)throw Error('NUMBER')
 return Number(x)
}
export function parseCSV(input){
 if(typeof input!=='string'||input.length>100000||input.includes('"'))throw Error('FORMAT')
 const [head,...lines]=input.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').replace(/\n$/,'').split('\n')
 if(head!==columns||!lines.length||lines.length>250)throw Error('SCHEMA')
 return lines.map(row=>{
  const parts=row.split(',')
  if(parts.length!==8||parts.some(x=>!safeId(x)))throw Error('IDENTIFIER')
  const [route,shop,order,line,listing,units,amt,currency]=parts
  if(!Object.hasOwn(routes,route))throw Error('ROUTE')
  const [market,provider,origin]=routes[route]
  if(currency!==(market==='ID'?'IDR':'MYR'))throw Error('CURRENCY')
  return {market,provider,origin,shop,order,line,listing,units:number(units,500),amount:number(amt,10000000000),currency}
 })
}
// Run the entire normalized file in a scratch transaction. One error rolls it all back.
// The caller supplies pre-verified seller and listing mappings. No free-text auto-match.
export function simulate(db,raw){
 const rows=parseCSV(raw)
 const lookup=db.prepare('SELECT sku FROM listing WHERE market=? AND provider=? AND shop=? AND origin=? AND listing=?')
 const seen=db.prepare('SELECT fingerprint FROM receipt WHERE market=? AND provider=? AND shop=? AND order_id=? AND line_id=?')
 const insert=db.prepare('INSERT INTO receipt VALUES (?,?,?,?,?,?,?,?,?)')
 let accepted=0,duplicates=0
 db.exec('BEGIN IMMEDIATE')
 try {
  for(const x of rows){
   const {market,provider,shop,origin,order,line,listing,units}=x
   const mapped=lookup.get(market,provider,shop,origin,listing)
   if(!mapped)throw Error('UNMAPPED')
   const key=[market,provider,shop,order,line]
   const fingerprint=JSON.stringify([origin,listing,mapped.sku,units,x.amount,x.currency])
   const prior=seen.get(...key)
   if(prior){
    if(prior.fingerprint!==fingerprint)throw Error('CONFLICT')
    duplicates++;continue
   }
   insert.run(...key,origin,mapped.sku,units,fingerprint);accepted++
  }
  db.exec('COMMIT')
  return {accepted,duplicates}
 }catch(e){db.exec('ROLLBACK');throw e}
}
