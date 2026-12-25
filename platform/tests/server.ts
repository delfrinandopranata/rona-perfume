// The local server for tests that open it in a browser. The system hands out a free port, so any number of test files can run side by side.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const root = import.meta.dirname + '/../../'
export interface Server { base: string; /** What the server said while it started. */ said: string; stop(): void }
export async function serve(more: string[] = []): Promise<Server> {
  if (!existsSync(root + 'platform/web/dist/index.html')) throw new Error('Run npm run platform:build first')
  const child = spawn(process.execPath, ['platform/tools/dev.ts', '--dist', ...more], { cwd: root, env: { ...process.env, PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe'] }); let said = ''
  const base = await new Promise<string>((ok, no) => { const see = (b: Buffer) => { said += b; const at = /^(http:\S+)  staff: /m.exec(said); if (at) ok(at[1]) }; child.stdout.on('data', see); child.stderr.on('data', see); child.on('error', no); child.on('exit', c => no(new Error(`server stopped (${c}): ${said}`))) })
  return { base, said, stop: () => { child.kill() } }
}
