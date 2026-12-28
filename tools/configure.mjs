import {readFileSync,writeFileSync} from 'node:fs'
import {cli,misuse} from './cli.ts'
const tool={about:'Writes wrangler.jsonc for the pilot, bound to one synthetic D1 database. It never overwrites a file.',examples:['node tools/configure.mjs 00000000-0000-4000-8000-000000000000'],usage:['node tools/configure.mjs <database id>'],words:[1,1]}
const id=cli(tool).words[0]
if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))misuse(tool,'Give the id of the dedicated synthetic D1 database.')
const c=JSON.parse(readFileSync('wrangler.example.jsonc'))
c.d1_databases[0].database_id=id
writeFileSync('wrangler.jsonc',JSON.stringify(c,null,2)+'\n',{flag:'wx',mode:0o600})
console.log('✓ Wrote wrangler.jsonc')
