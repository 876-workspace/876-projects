import { existsSync } from 'node:fs'

export type ScopeSupport = 'system' | 'user' | null

/** Which systemd manager can give a process its own transient scope on this machine. */
export function detectScopeSupport(
  env: Record<string, string | undefined> = process.env,
  platform: NodeJS.Platform = process.platform,
  uid: number | null = process.getuid?.() ?? null,
  exists: (path: string) => boolean = existsSync
): ScopeSupport {
  if (platform !== 'linux' || uid === null) return null
  if (uid === 0 && exists('/run/systemd/system')) return 'system'
  if (env.XDG_RUNTIME_DIR && exists(`/run/user/${uid}/systemd`)) return 'user'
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
