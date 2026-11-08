/**
 * Dev-time counterpart of the tsup `hosted-compose-substitution` plugin.
 * Registered with `--import` by `pnpm dev:api`; applies the shared rule so dev
 * and build substitute the same module.
 */
import { register } from 'node:module'

register('./hosted-providers-hooks.mjs', import.meta.url)
