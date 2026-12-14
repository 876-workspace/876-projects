import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export type ScopeSupport = 'system' | 'user' | null

/** Find the caller's own user manager even when SSH did not set XDG_RUNTIME_DIR. */
export function userScopeRuntimeDir(
  env: Record<string, string | undefined>,
  uid: number,
  exists: (path: string) => boolean = existsSync
): string | undefined {
  const hostDir = `/run/user/${uid}`
  const configured = env.XDG_RUNTIME_DIR?.trim()
  for (const directory of [configured, hostDir]) {
    if (directory && exists(join(directory, 'systemd'))) return directory
  }
}

/** A child detached only by process group would still be killed with this unit. */
export function insideSystemdScope(
  platform: NodeJS.Platform = process.platform,
  read: (path: string, encoding: 'utf8') => string = readFileSync
): boolean {
  if (platform !== 'linux') return false
  try {
    return read('/proc/self/cgroup', 'utf8')
      .split('\n')
      .some((line) => line.split('/').some((part) => part.endsWith('.scope')))
  } catch {
    return false
  }
}

/** Which systemd manager can give a process its own transient scope on this machine. */
export function detectScopeSupport(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  uid: number | null = process.getuid?.() ?? null,
  exists: (path: string) => boolean = existsSync
): ScopeSupport {
  if (platform !== 'linux' || uid === null) return null
  if (uid === 0 && exists('/run/systemd/system')) return 'system'
  if (userScopeRuntimeDir(env, uid, exists)) return 'user'
  return null
}

/**
 * Wraps a command in `systemd-run --scope` so it lives in its own cgroup
 * outside the caller's login session or worker scope. `properties` become
 * `-p Name=Value` unit settings (for example a memory cap).
 */
export function scopedUnitCommand(
  command: string[],
  unitName: string,
  support: ScopeSupport = detectScopeSupport(),
  properties: Readonly<Record<string, string>> = {}
): string[] {
  if (!support) return command
  const safeUnit = unitName.replace(/[^A-Za-z0-9_.-]/g, '-')
  return [
    'systemd-run',
    ...(support === 'user' ? ['--user'] : []),
    '--scope',
    '--quiet',
    '--collect',
    `--unit=${safeUnit}`,
    ...Object.entries(properties).flatMap(([name, value]) => [
      '-p',
      `${name}=${value}`,
    ]),
    '--',
    ...command,
  ]
}
