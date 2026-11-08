/**
 * Dev-time counterpart of the tsup `mcp-extensions-substitution` plugin.
 * Registered with `--import` by `pnpm dev`; applies the shared rule so dev and
 * build substitute the same module.
 */
import { register } from 'node:module'

register('./hosted-mcp-hooks.mjs', import.meta.url)
