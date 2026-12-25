import {catalog,channels,format,total,allocation} from './model.mjs'
const $=id=>document.getElementById(id)
let lang=0,market='ID',filter=0,version=0,stock=null
const bags={ID:new Map(),MY:new Map()}
const t=(...s)=>s[lang]
const item=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el}
const button=(s,action)=>{const el=item('button',s);el.onclick=action;return el}
const money=x=>format(x,market,lang)
function drawCart(){
 const bag=bags[market], lines=[...bag].map(([id,qty])=>({id,qty}))
 $('bag').textContent=t('Tas','Beg','Bag')+' ('+lines.reduce((n,x)=>n+x.qty,0)+')'
 $('cartTitle').textContent=t('Pilihanmu','Pilihan anda','Your edit')
 $('empty').textContent=lines.length?'':t('Belum ada produk.','Belum ada produk.','Your bag is empty.')
 $('said').textContent='';$('lines').replaceChildren()
 for(const {id,qty} of lines){
  const p=catalog.find(x=>x.id===id),row=item('div','')
  row.className='line'
  row.append(item('span',qty+' × '+p.name+' · '+money(qty*p[market])),button(t('Hapus','Buang','Remove'),()=>{bag.delete(id);drawCart();drawGrid();$('close').focus()}))
  $('lines').append(row)
 }
 $('amount').textContent=t('Subtotal','Jumlah kecil','Subtotal')+' · '+money(total(lines,market))
 $('safe').textContent=t('Simulasi saja. Tidak ada pesanan atau pembayaran.','Simulasi sahaja. Tiada pesanan atau bayaran.','Simulation only. No order or payment is created.')
 $('clear').textContent=t('Kosongkan tas','Kosongkan beg','Empty bag')
 $('clear').disabled=!lines.length
}
function drawGrid(){
 const names=[t('Semua','Semua','All'),t('Segar','Segar','Fresh'),t('Bunga','Bunga','Floral'),t('Kayu','Kayu','Woody'),t('Sampel','Sampel','Samples'),t('Mitra','Rakan niaga','Partner houses')]
 $('filters').replaceChildren(...names.map((name,i)=>{
  const b=button(name,()=>{filter=i;drawGrid();$('filters').children[i].focus()})
  b.setAttribute('aria-pressed',String(i===filter));return b
 }))
 const grid=$('grid');grid.replaceChildren()
 $('stock').textContent=stock?t('Stok simulasi tersedia','Stok simulasi tersedia','Demo inventory loaded'):t('Katalog saja · stok belum diketahui','Katalog sahaja · stok belum diketahui','Browse only · stock unknown')
 for(const p of catalog.filter(p=>p[market]&&(filter===0||(filter===5?p.brand!=='Rona':filter===p.family+1)))){
  const card=item('article',''),row=item('div',''),bag=bags[market]
  card.dataset.tone=p.family;row.className='row'
  card.append(item('small',p.brand+' · '+(p.kit?'3 × ':'')+p.ml+' ml'),item('h3',p.name),item('p',p.notes[lang]))
  const label=t('Tambah','Tambah','Add')
  const add=button(label,()=>{bag.set(p.id,(bag.get(p.id)||0)+1);drawCart();drawGrid()
   // The grid was drawn again, so the new button takes the focus. The dialog hands it back there when it closes.
   ;([...grid.children].map(c=>c.lastChild.lastChild).find(b=>b.dataset.id===p.id&&!b.disabled)||$('bag')).focus()
   $('drawer').showModal();$('said').textContent=t('Ditambahkan: ','Ditambah: ','Added: ')+p.name+' · '+bag.get(p.id)})
  add.dataset.id=p.id;add.setAttribute('aria-label',label+' '+p.name);add.disabled=!stock||(bag.get(p.id)||0)>=Math.min(9,stock[p.id]||0)
  row.append(item('strong',money(p[market])),add);card.append(row);grid.append(card)
 }
}
function desk(){
 const labels=[t('Stok siap','Stok sedia','Ready units'),t('Cadangan','Simpanan','Safety stock'),...channels[market]]
 const values=labels.map((name,i)=>{
  const l=item('label',name),e=item('input','');e.type='number';e.min='0';e.max='1000000';e.step='1';e.value=i===0?'12':i===1?'2':'1'
  l.append(e);return l
 })
 $('inputs').replaceChildren(...values)
 const calc=()=>{
  try{
   const [units,buffer,...counts]=values.map(l=>l.lastChild.valueAsNumber)
   const {allowed,remaining}=allocation(units,buffer,counts)
   $('result').dataset.bad=String(!allowed)
   $('result').textContent=allowed?t('Belum dialokasikan','Belum diperuntukkan','Still available')+' · '+remaining:t('Tahan · kelebihan alokasi','Tahan · lebihan peruntukan','Hold · overallocated by')+' '+(-remaining)
  }catch{$('result').textContent=t('Gunakan bilangan bulat positif atau nol.','Gunakan nombor bulat positif atau sifar.','Use zero or positive whole numbers.')}
 }
 values.forEach(l=>l.lastChild.oninput=calc);calc()
}
function render(){
 document.documentElement.lang=['id','ms','en'][lang]
 const labels={
 note:['Pratinjau · Semua produk dan harga fiktif','Pratonton · Produk dan harga rekaan','Preview · Fictional products and prices'],
 kicker:['Koleksi 01 / Arsip aroma','Koleksi 01 / Arkib haruman','Collection 01 / The scent archive'],
 headline:['Tiga waktu dalam satu hari.','Tiga detik dalam sehari.','A day in three scents.'],
 detail:['Dari jeruk bali di pagi hari hingga hangatnya cendana saat senja. Temukan Pagi, Sela, dan Bara dalam tiga sampel.','Dari limau bali pagi hingga hangatnya cendana waktu senja. Terokai Pagi, Sela dan Bara dalam tiga sampel.','Pomelo at sunrise, jasmine at noon, sandalwood after dark. Meet Pagi, Sela and Bara in three small vials.'],
 explore:['Lihat sampel ↓','Lihat sampel ↓','Explore the trio ↓'],collection:['Pilih aromamu','Pilih haruman anda','Find your scent'],
 deskTitle:['Simulasi stok','Simulasi stok','Stock allocation lab'],reset:['Atur ulang','Tetapkan semula','Reset'],
 deskText:['Bagi stok Pagi antar kanal tanpa menjual botol yang sama dua kali. Simulasi tidak terhubung ke toko.','Agihkan stok Pagi tanpa menjual botol yang sama dua kali. Simulasi tiada sambungan ke kedai.','Split a separate example batch of Pagi across channels. No store is connected and no allocation is sent.'],
 footer:['Data contoh · sesi ini saja','Data contoh · sesi ini sahaja','Demo data · session only']}
 for(const [id,copy] of Object.entries(labels))$(id).textContent=copy[lang]
 for(const [id,words] of Object.entries({lang:['Bahasa','Bahasa','Language'],market:['Negara','Negara','Market'],close:['Tutup','Tutup','Close'],filters:['Saring','Tapis','Filter']}))$(id).setAttribute('aria-label',words[lang])
 $('drawer').setAttribute('aria-labelledby','cartTitle');drawCart();drawGrid();desk()
}
async function load(){
 const request=++version;stock=null;drawGrid()
 try{
  const r=await fetch('/api/demo?market='+market,{cache:'no-store'})
  if(!r.ok)return
  const data=await r.json()
  if(request===version&&data.mode==='synthetic'&&data.market===market){stock=data.stock;drawGrid()}
 }catch{ /* catalogue only */ }
}
$('market').onchange=()=>{market=$('market').value;stock=null;filter=0;render();load()}
$('lang').onchange=()=>{const old=Array.from($('inputs').children,x=>x.lastChild.value);lang=Number($('lang').value);render();old.forEach((v,i)=>$('inputs').children[i].lastChild.value=v);$('inputs').firstChild.lastChild.oninput()}
$('bag').onclick=()=>$('drawer').showModal()
$('close').onclick=()=>$('drawer').close()
$('clear').onclick=()=>{bags[market].clear();drawCart();drawGrid();$('close').focus()}
$('reset').onclick=desk
$('explore').onclick=()=>{filter=4;drawGrid()}
addEventListener('offline',()=>{version++;stock=null;drawGrid()})
addEventListener('online',load)
render();load()
if('serviceWorker' in navigator&&location.protocol==='https:')navigator.serviceWorker.register('/sw.js').catch(()=>{})
