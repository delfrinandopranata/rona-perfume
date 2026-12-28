import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {simulate} from '../src/channels.mjs'
import {cli} from './cli.ts'
const {words}=cli({about:'Imports a file of marketplace orders twice into a throwaway database and shows the stock.',examples:['npm run import:demo','node tools/rehearse.mjs fixtures/channel-orders.csv'],usage:['node tools/rehearse.mjs [csv file]'],words:[0,1]})
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('fixtures/rehearsal.sql','utf8'))
const data=readFileSync(words[0]||'fixtures/channel-orders.csv','utf8')
console.log('Scratch run',simulate(db,data))
console.log('Replay',simulate(db,data))
console.table(db.prepare('SELECT * FROM balance ORDER BY market').all())
db.close()
