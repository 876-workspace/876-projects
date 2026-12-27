import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { userInfo } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

import {
  DAEMON_LOCK_HELD_EXIT_CODE,
  daemonPaths,
  SESSION_ENV_NAMES,
  SYSTEMD_UNIT,
  systemdUnitPath,
} from '@876/projects/agent-daemon'

import { readLock } from './lock.js'
import { isProcessAlive } from './watcher.js'

const run = promisify(execFile)

export type ServiceRunner = (file: string, args: string[]) => Promise<void>
export const execRunner: ServiceRunner = async (file, args) => {
  const uid = process.getuid?.()
  const runtimeDir =
    process.env.XDG_RUNTIME_DIR ??
    (uid !== undefined && existsSync(`/run/user/${uid}`)
      ? `/run/user/${uid}`
      : undefined)
  const env = runtimeDir
    ? { ...process.env, XDG_RUNTIME_DIR: runtimeDir }
    : process.env
  await run(file, args, { timeout: 15_000, env })
}

/** The systemd manager that owns an active daemon unit, if any. */
export async function runningServiceManager(
  runner: ServiceRunner = execRunner,
  platform: NodeJS.Platform = process.platform
): Promise<'user' | 'system' | null> {
  if (platform !== 'linux') return null
  const active = (args: string[]) =>
    runner('systemctl', args).then(
      () => true,
      () => false
    )
  if (await active(['--user', 'is-active', SYSTEMD_UNIT])) return 'user'
  if (await active(['is-active', SYSTEMD_UNIT])) return 'system'
  return null
}

export const LAUNCHD_LABEL = 'com.876.eight76-daemon'

export const launchdPlistPath = (homeDir: string) =>
  join(homeDir, 'Library', 'LaunchAgents', `${LAUNCHD_LABEL}.plist`)

export function systemdUnit(input: {
  node: string
  daemonEntry: string
  path: string
}) {
  return `[Unit]
Description=876 agent daemon

[Service]
ExecStart=${input.node} ${input.daemonEntry}
Environment=PATH=${input.path}
# A service never keeps the variables of whichever session installed or imported them.
# Names only: systemd cannot unset by prefix, so the daemon also drops CLAUDE_CODE_* (except host deployment settings) and PROJECTS_WORKER_* on start.
UnsetEnvironment=${SESSION_ENV_NAMES.join(' ')}
Restart=always
RestartSec=5
# Another live daemon holds the lock: end here instead of restarting until it exits.
RestartPreventExitStatus=${DAEMON_LOCK_HELD_EXIT_CODE}
# Workers run in their own scopes; stopping or losing the daemon leaves them running.
KillMode=process
OOMScoreAdjust=-500

[Install]
WantedBy=default.target
`
}

export function launchdPlist(input: {
  node: string
  daemonEntry: string
  path: string
}) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LAUNCHD_LABEL}</string>
  <key>ProgramArguments</key>
  <array><string>${input.node}</string><string>${input.daemonEntry}</string></array>
  <key>EnvironmentVariables</key><dict><key>PATH</key><string>${input.path}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
`
}

/** Writes the user service definition and enables it. Returns its path. */
export async function installService(input: {
  homeDir: string
  platform: string
  node: string
  daemonEntry: string
  path: string
  uid: number
  username?: string
  runner?: ServiceRunner
}): Promise<string> {
  const runner = input.runner ?? execRunner
  if (input.platform === 'darwin') {
    const file = launchdPlistPath(input.homeDir)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, launchdPlist(input))
    await runner('launchctl', ['bootstrap', `gui/${input.uid}`, file])
    return file
  }
  const file = systemdUnitPath(input.homeDir)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, systemdUnit(input))
  await runner('systemctl', ['--user', 'daemon-reload'])
  await runner('systemctl', ['--user', 'enable', '--now', SYSTEMD_UNIT])
  // Enable user lingering so systemd --user keeps the daemon alive after the
  // starting SSH/login session disconnects. Best-effort for environments without logind.
  const user =
    input.username ??
    (() => {
      try {
        return userInfo().username
      } catch {
        return undefined
      }
    })()
  await runner(
    'loginctl',
    user ? ['enable-linger', user] : ['enable-linger']
  ).catch(() => undefined)
  return file
}

/**
 * Rewrites an installed systemd unit that differs from the current one, keeping
 * the command and PATH it was installed with. Returns its path when it changed.
 * The running service is not restarted.
 */
export async function updateService(input: {
  homeDir: string
  platform: string
  runner?: ServiceRunner
}): Promise<string | null> {
  if (input.platform !== 'linux') return null
  const file = systemdUnitPath(input.homeDir)
  const current = await readFile(file, 'utf8').catch(() => null)
  const command = current?.match(/^ExecStart=(\S+) (.+)$/m)
  const path = current?.match(/^Environment=PATH=(.*)$/m)
  if (!command || !path) return null
  const next = systemdUnit({
    node: command[1]!,
    daemonEntry: command[2]!,
    path: path[1]!,
  })
  if (next === current) return null
  await writeFile(file, next)
  await (input.runner ?? execRunner)('systemctl', ['--user', 'daemon-reload'])
  return file
}

/**
 * The pid of a live daemon that runs outside the installed systemd unit, so
 * the service cannot run. Null when there is none or no unit is installed.
 */
export async function daemonOutsideUnit(input: {
  homeDir: string
  platform: string
  env: Record<string, string | undefined>
  readCgroup?: (pid: number) => Promise<string>
}): Promise<number | null> {
  if (input.platform !== 'linux' || input.env.PROJECTS_DAEMON_DIR) return null
  if (!existsSync(systemdUnitPath(input.homeDir))) return null
  const holder = await readLock(daemonPaths(input.homeDir).lock)
  if (!holder || !(await isProcessAlive(holder.pid, holder.startTime)))
    return null
  const readCgroup =
    input.readCgroup ??
    ((pid: number) => readFile(`/proc/${pid}/cgroup`, 'utf8'))
  const cgroup = await readCgroup(holder.pid).catch(() => null)
  return cgroup === null || cgroup.includes(`/${SYSTEMD_UNIT}`)
    ? null
    : holder.pid
}

export async function uninstallService(input: {
  homeDir: string
  platform: string
  uid: number
  runner?: ServiceRunner
}): Promise<string> {
  const runner = input.runner ?? execRunner
  if (input.platform === 'darwin') {
    const file = launchdPlistPath(input.homeDir)
    await runner('launchctl', ['bootout', `gui/${input.uid}/${LAUNCHD_LABEL}`])
    await rm(file, { force: true })
    return file
  }
  const file = systemdUnitPath(input.homeDir)
  await runner('systemctl', ['--user', 'disable', '--now', SYSTEMD_UNIT])
  await rm(file, { force: true })
  await runner('systemctl', ['--user', 'daemon-reload'])
  return file
}
