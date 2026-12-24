import {execFileSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
export const read = p => readFileSync(path.join(root, p), 'utf8')
export const json = p => JSON.parse(read(p))
/** Files that Git would publish: tracked, plus new files that are not ignored. */
export const files = (...globs) => execFileSync('git', ['ls-files', '-co', '--exclude-standard', ...globs], {cwd: root, encoding: 'utf8'}).split('\n').filter(Boolean)
