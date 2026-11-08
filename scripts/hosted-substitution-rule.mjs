/**
 * Single rule for hosted build-time substitution, shared by the tsup plugin
 * (build) and the Node loader hook (dev). Community source never references a
 * private module; a hosted distribution points an entry variable at its own.
 */
import { resolve } from 'node:path'

/** Entry path from the environment, resolved against `cwd`; undefined when unset. */
export function hostedEntry(name, env = process.env, cwd = process.cwd()) {
  const value = env[name]?.trim()
  return value ? resolve(cwd, value) : undefined
}

/** Matches `./hosted-compose` or `./hosted-compose.js` imported by `providers/index.*`. */
export const HOSTED_COMPOSE_SPECIFIER = /^\.\/hosted-compose(\.[cm]?[jt]s)?$/

export function isHostedComposeImport(specifier, importer = '') {
  return (
    HOSTED_COMPOSE_SPECIFIER.test(specifier) &&
    /[\\/]providers[\\/]index\./.test(importer)
  )
}
