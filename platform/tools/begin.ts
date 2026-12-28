// The first rows of a real company: one seller for each market and its owner. No product, price or person is made up.
//   node platform/tools/begin.ts <address> ID "<registered name>" "<owner>" [MY "<registered name>" "<owner>"]
// It writes a file for an empty database and a private file with the owners' links. It sends nothing anywhere.
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli, misuse } from '../../tools/cli.ts'
import type { Tool } from '../../tools/cli.ts'
import { newId, secret, sha } from '../server/core.ts'
import { quote } from './synthetic.ts'

export interface Seller { market: 'ID' | 'MY'; name: string; owner: string }
export async function beginSql(sellers: Seller[], now: number) {
  if (!sellers.length || new Set(sellers.map(x => x.market)).size !== sellers.length || sellers.some(x => !['ID', 'MY'].includes(x.market) || !x.name.trim() || !x.owner.trim())) throw Error('Give each market once, with the registered name and the owner')
  const sql: string[] = [], invites: { handle: string; token: string }[] = [], people = new Map<string, string>()
  for (const x of sellers) {
    const entity = newId('en'), staff = newId('st'), handle = x.market.toLowerCase() + '.owner', token = secret(24), who = x.owner.trim().toLowerCase()
    // The same owner in both markets stays one person, so nobody approves their own request through the other account.
    const person = people.get(who) ?? newId('pe'); people.set(who, person)
    // A market that exists already is left alone. The rows after it then have no company to belong to, and the file stops.
    sql.push(`INSERT INTO entity(id,name,market,currency,state) SELECT ${quote(entity)},${quote(x.name.trim())},${quote(x.market)},${quote(x.market === 'ID' ? 'IDR' : 'MYR')},'active' WHERE NOT EXISTS(SELECT 1 FROM entity WHERE market=${quote(x.market)});`,
      `INSERT INTO setting(entity,key,value) VALUES(${quote(entity)},'storefront','0');`,
      `INSERT INTO staff(id,person,entity,handle,name,state) VALUES(${[staff, person, entity, handle, x.owner.trim(), 'invited'].map(quote).join(',')});`,
      ...['owner', 'admin'].map(r => `INSERT INTO staff_grant(staff,role,location) VALUES(${quote(staff)},'${r}','*');`), `INSERT INTO invite(hash,staff,expires) VALUES(${quote(await sha(token))},${quote(staff)},${now + 2 * 86400000});`)
    invites.push({ handle, token })
  }
  return { sql, invites }
}
if (process.argv[1] === import.meta.filename) {
  const tool: Tool = {
    about: 'Writes the first rows of a real company: one seller for each market and its owner. It sends nothing anywhere.',
    examples: ['node platform/tools/begin.ts https://example.com ID "PT Contoh" "Owner Name"'], usage: ['node platform/tools/begin.ts <address> ID "<registered name>" "<owner>" [MY "<registered name>" "<owner>"]'], words: [4, 7],
    notes: ['proof/begin.sql is for a migrated and empty database.', 'proof/begin-invitations.txt holds the owners’ links, valid for 2 days. Keep it private.']
  }
  const [address, ...rest] = cli(tool).words, sellers: Seller[] = []; for (let i = 0; i < rest.length; i += 3) sellers.push({ market: rest[i] as Seller['market'], name: rest[i + 1] ?? '', owner: rest[i + 2] ?? '' })
  if (!/^https:\/\/[\w.-]+$/.test(address)) misuse(tool, 'Give the address of the site first, such as https://example.com.')
  const { sql, invites } = await beginSql(sellers, Date.now()).catch((e: Error) => misuse(tool, e.message + '.')), proof = join(import.meta.dirname, '..', '..', 'proof'); mkdirSync(proof, { recursive: true })
  writeFileSync(join(proof, 'begin.sql'), sql.join('\n') + '\n', { mode: 0o600 }); writeFileSync(join(proof, 'begin-invitations.txt'), invites.map(x => `${x.handle}: ${address}/staff#invite=${x.token}`).join('\n') + '\n', { mode: 0o600 })
  console.log('✓ proof/begin.sql holds the first rows, for a migrated and empty database\n✓ proof/begin-invitations.txt holds the owners’ links, valid for 2 days. Keep it private.')
}
