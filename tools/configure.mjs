import {readFileSync,writeFileSync} from 'node:fs'
const id=process.argv[2]||''
if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))throw Error('Provide the dedicated synthetic D1 UUID')
const c=JSON.parse(readFileSync('wrangler.example.jsonc'))
c.d1_databases[0].database_id=id
writeFileSync('wrangler.jsonc',JSON.stringify(c,null,2)+'\n',{flag:'wx',mode:0o600})
