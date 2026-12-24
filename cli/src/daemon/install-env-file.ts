import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ENV_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

/**
 * An install's secrets live in an env file the owner keeps (mode 0600), named
 * by `envFile` on the install; accounts.json and profiles.json hold only its
 * path. Lines are `NAME=value`, optionally prefixed with `export`; blank lines
 * and `#` comments are skipped.
 */
export function readInstallEnvFile(
  path: string,
  home: string = homedir()
): Record<string, string> {
  const file = path.startsWith('~/') ? join(home, path.slice(2)) : path
  const mode = statSync(file).mode
  if (mode & 0o077)
    throw new Error(
      `Install env file ${path} is readable by other users; run chmod 600 ${path}.`
    )
  const values: Record<string, string> = {}
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const assignment = line.replace(/^export\s+/, '')
    const eq = assignment.indexOf('=')
    const name = eq > 0 ? assignment.slice(0, eq).trim() : ''
    if (!ENV_NAME_RE.test(name))
      throw new Error(`Install env file ${path} has a line that is not NAME=value.`)
    let value = assignment.slice(eq + 1).trim()
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1)
    values[name] = value
  }
  return values
}

/** The env file's values, or none when the route names no file. Throws when the file is unsafe or unreadable. */
export function installEnvFileValues(
  route: { envFile?: string },
  home?: string
): Record<string, string> {
  return route.envFile ? readInstallEnvFile(route.envFile, home) : {}
}
