// What changes when Cloudflare's own build machine runs the deployment (Workers Builds) instead of a person's computer.
/** The only branch that is published. A tested round is pushed here, nothing else. */
export const RELEASE = 'release/live'
type Vars = Record<string, string | undefined>
export const cloud = (env: Vars) => env.WORKERS_CI === '1'
/** Why this build must not publish, or null. */
export const refuse = (env: Vars) => cloud(env) && env.WORKERS_CI_BRANCH !== RELEASE ? `Only ${RELEASE} is published, not ${env.WORKERS_CI_BRANCH ?? 'an unnamed branch'}.` : null
/** The environment for Wrangler. The build machine sets a name that wins over every configuration file. With it the test of the plan would go to the live Worker, and be deleted there on a paid plan, so it is taken out. */
export const wranglerEnv = (env: Vars): Vars => { const { WRANGLER_CI_OVERRIDE_NAME: _, ...rest } = env; return { ...rest, WRANGLER_SEND_METRICS: 'false', CI: '1' } }
