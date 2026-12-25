import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'

import type { HostEnvironment } from '../env.js'
import {
  agyHomeOf,
  detectAccounts,
  expandConfigLocation,
  readProviderAccountMetadata,
} from './accounts.js'
import type { InstallRoute } from './launch-target.js'

/** Harnesses with a usage reader that needs only the install's directory. */
const READABLE = new Set(['agy', 'claude', 'codex', 'grok'])

/**
 * The files a harness rewrites on sign-in. Only their modification times are
 * read; they hold tokens and are never opened.
 */
export function signInFiles(
  harness: string,
  env: Record<string, string>
): string[] {
  const home = env.HOME ?? ''
  if (harness === 'claude' && env.CLAUDE_CONFIG_DIR)
    return [join(env.CLAUDE_CONFIG_DIR, '.credentials.json')]
  if (harness === 'codex' && env.CODEX_HOME)
    return [join(env.CODEX_HOME, 'auth.json')]
  if (harness === 'grok' && env.GROK_HOME)
    return [join(env.GROK_HOME, 'auth.json')]
  if (harness === 'agy' && home)
    return [
      join(home, '.gemini', 'oauth_creds.json'),
      join(home, '.gemini', 'antigravity-cli', 'antigravity-oauth-token'),
    ]
  return []
}

export async function signInStamp(files: readonly string[]): Promise<string> {
  const times = await Promise.all(
    files.map((file) =>
      stat(file)
        .then((found) => String(found.mtimeMs))
        .catch(() => '')
    )
  )
  return times.join('|')
}

async function claudeIdentity(dir: string): Promise<string | null> {
  const files = [join(dir, '.claude.json')]
  if (basename(dir) === '.claude')
    files.push(join(dirname(dir), '.claude.json'))
  for (const file of files) {
    const oauth = await readFile(file, 'utf8')
      .then(
        (text) =>
          (
            JSON.parse(text) as {
              oauthAccount?: { accountUuid?: string; organizationUuid?: string }
            }
          ).oauthAccount
      )
      .catch(() => undefined)
    // Limits belong to the organization, so the same user in another one differs.
    if (oauth?.accountUuid)
      return `${oauth.accountUuid}:${oauth.organizationUuid ?? ''}`
  }
  return null
}

/**
 * A digest of who the install is signed in as, or null when that cannot be told
 * without opening a token file (Codex, Grok).
 */
export async function signedInIdentity(
  harness: string,
  env: Record<string, string>,
  homeDir: string
): Promise<string | null> {
  const identity =
    harness === 'claude' && env.CLAUDE_CONFIG_DIR
      ? await claudeIdentity(env.CLAUDE_CONFIG_DIR)
      : harness === 'agy' && env.HOME
        ? ((
            await readProviderAccountMetadata({
              harness,
              configDir: join(env.HOME, '.gemini'),
              homeDir,
            }).catch(() => null)
          )?.hashIdentity ?? null)
        : harness === 'grok' && env.GROK_HOME
          ? ((
              await readProviderAccountMetadata({
                harness,
                configDir: env.GROK_HOME,
                homeDir,
              }).catch(() => null)
            )?.hashIdentity ?? null)
          : null
  return identity ? createHash('sha256').update(identity).digest('hex') : null
}

/**
 * A read-only launch environment for each install found on this machine that
 * shows a sign-in: a sign-in file, or a recorded Claude or Antigravity identity.
 */
export async function discoveredInstalls(
  host: HostEnvironment
): Promise<InstallRoute[]> {
  const found: InstallRoute[] = []
  for (const install of await detectAccounts(host).catch(() => [])) {
    if (!READABLE.has(install.harness)) continue
    const dir = expandConfigLocation(install.configLocation, host.homeDir)
    const env: Record<string, string> =
      install.harness === 'claude'
        ? { CLAUDE_CONFIG_DIR: dir }
        : install.harness === 'codex'
          ? { CODEX_HOME: dir }
          : install.harness === 'grok'
            ? { GROK_HOME: dir }
            : { HOME: agyHomeOf(dir) }
    const files = signInFiles(install.harness, { HOME: host.homeDir, ...env })
    // A Codex identity is minted here, so it proves no sign-in.
    const identified =
      install.harness !== 'codex' && install.confidence === 'high'
    if (!identified && !(await signInStamp(files)).replaceAll('|', '')) continue
    found.push({
      harness: install.harness as InstallRoute['harness'],
      model: '',
      env,
    })
  }
  return found
}
