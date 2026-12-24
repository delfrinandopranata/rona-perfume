// Seeds the shared template once, so parallel test files do not each repeat it.
import { open } from './rig.ts'

await (await open()).close()
