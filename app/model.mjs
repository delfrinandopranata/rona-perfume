// Fixture values use whole rupiah or Malaysian sen. No cross-market conversion.
export const catalog=[
 {id:'S01',name:'Pagi',brand:'Rona',ml:30,family:0,notes:['Jeruk bali · teh hijau','Limau bali · teh hijau','Pomelo · green tea'],ID:389000,MY:11900},
 {id:'S02',name:'Sela',brand:'Rona',ml:30,family:1,notes:['Melati · daun pandan','Melur · daun pandan','Jasmine · pandan leaf'],ID:429000,MY:12900},
 {id:'S03',name:'Bara',brand:'Rona',ml:50,family:2,notes:['Cendana · lada merah muda','Cendana · lada merah jambu','Sandalwood · pink pepper'],ID:689000,MY:20900},
 {id:'D01',name:'Trio',brand:'Rona',ml:2,kit:true,family:3,notes:['Tiga sampel · Pagi, Sela, Bara','Tiga sampel · Pagi, Sela, Bara','Three samples · Pagi, Sela, Bara'],ID:99000,MY:2900},
 {id:'P01',name:'Ember 04',brand:'Atelier Example',ml:50,family:2,notes:['Akar wangi · kulit jeruk','Vetiver · kulit oren','Vetiver · orange zest'],ID:790000,MY:23900},
 {id:'P02',name:'Veil 07',brand:'Studio Example',ml:10,family:1,notes:['Iris · pir','Iris · pir','Iris · pear'],ID:199000,MY:null}
]
export const channels={ID:['Shopee','Lazada','Tokopedia','TikTok Shop','Blibli','Web','POS'],MY:['Shopee','Lazada','TikTok Shop','Web','POS']}
export function total(lines,market){
 if(!Object.hasOwn(channels,market))throw Error('MARKET')
 const ids=new Set()
 let sum=0
 for(const line of lines){
  const item=catalog.find(x=>x.id===line.id)
  if(!item?.[market]||!Number.isInteger(line.qty)||line.qty<1||line.qty>9||ids.has(line.id))throw Error('ITEM')
  ids.add(line.id);sum+=item[market]*line.qty
 }
 return sum
}
export function format(amount,market,lang){
 if(!Number.isSafeInteger(amount)||!Object.hasOwn(channels,market))throw Error('MONEY')
 return new Intl.NumberFormat(['id-ID','ms-MY','en-GB'][lang],{style:'currency',currency:market==='ID'?'IDR':'MYR',minimumFractionDigits:market==='ID'?0:2,maximumFractionDigits:market==='ID'?0:2}).format(amount/(market==='ID'?1:100))
}
export function allocation(units,buffer,assigned){
 if(![units,buffer,...assigned].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000))throw Error('COUNT')
 const remaining=Math.max(0,units-buffer)-assigned.reduce((a,b)=>a+b,0)
 return {remaining,allowed:remaining>=0}
}
export function quoteCredit({origin,market,sku,value,expires,now,used}){
 const item=catalog.find(x=>x.id===sku)
 if(!Object.hasOwn(channels,market)||market!==origin||!item?.[market]||item.brand!=='Rona'||item.kit||used!==false||
 ![value,expires,now].every(Number.isSafeInteger)||value<=0||now<0||now>=expires)return 0
 return Math.min(value,item[market])
}
