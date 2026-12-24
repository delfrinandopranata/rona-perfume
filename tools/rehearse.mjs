import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {simulate} from '../src/channels.mjs'
const db=new DatabaseSync(':memory:')
db.exec(readFileSync('fixtures/rehearsal.sql','utf8'))
const data=readFileSync(process.argv[2]||'fixtures/channel-orders.csv','utf8')
console.log('Scratch run',simulate(db,data))
console.log('Replay',simulate(db,data))
console.table(db.prepare('SELECT * FROM balance ORDER BY market').all())
db.close()
