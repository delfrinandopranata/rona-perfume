// Local-only preview. Bind only to IPv4 loopback and expose files under app/.
import http from 'node:http'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,realpathSync,statSync} from 'node:fs'
import path from 'node:path'
import worker from '../src/worker.mjs'
import {cli} from './cli.ts'
cli({about:'Serves the pilot shop on this computer only, at http://127.0.0.1:4173.',examples:['npm start'],usage:['node tools/serve.mjs']})
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('migrations/0001_catalog.sql','utf8'))
const env={DB:{prepare:sql=>({bind:(...args)=>({all:async()=>({results:db.prepare(sql).all(...args)})})})}}
const base=realpathSync('app')
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.js':'text/javascript','.mjs':'text/javascript','.ttf':'font/ttf','.txt':'text/plain'}
http.createServer(async(req,res)=>{
 try {
  const url=new URL(req.url,'http://127.0.0.1:4173')
  if(url.pathname.startsWith('/api/')){
   const response=await worker.fetch(new Request(url,{method:req.method}),env)
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return
  }
  const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1))
  const file=realpathSync(path.join(base,rel))
  const mime=types[path.extname(file)]
  if(req.method!=='GET'||!file.startsWith(base+path.sep)||!mime||!statSync(file).isFile())throw Error()
  res.writeHead(200,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(readFileSync(file))
 }catch{res.writeHead(404);res.end()}
}).listen(4173,'127.0.0.1',()=>console.log('Rona pilot · http://127.0.0.1:4173'))
