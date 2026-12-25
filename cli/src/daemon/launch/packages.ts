import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

import type { PackageInstallMode } from '@876/projects/agent-types'

import { acquireLock } from '../lock.js'

/** What a launch does about packages before it starts. */
export type PackageStep = 'none' | 'install' | 'ask' | 'skip'

/**
 * The package table of Brief 05: a type that does not need packages starts
 * as it is; otherwise `--install` and `--no-install` win over the setting.
 */
export function packageStep(input: {
  needsPackages: boolean
  setting: PackageInstallMode
  flag?: boolean
}): PackageStep {
  if (!input.needsPackages) return 'none'
  if (input.flag === true) return 'install'
  if (input.flag === false) return 'skip'
  return input.setting
}

export type InstallCommand = { command: string; args: string[] }

const LOCKFILES: readonly [string, InstallCommand][] = [
  [
    'pnpm-lock.yaml',
    { command: 'pnpm', args: ['install', '--frozen-lockfile'] },
  ],
  ['package-lock.json', { command: 'npm', args: ['ci'] }],
  ['yarn.lock', { command: 'yarn', args: ['install', '--frozen-lockfile'] }],
  ['bun.lock', { command: 'bun', args: ['install', '--frozen-lockfile'] }],
  ['bun.lockb', { command: 'bun', args: ['install', '--frozen-lockfile'] }],
]

/**
 * The project's install command: its `packageManager` field first, then its
 * lockfile. Neither naming one is a refusal with the reason.
 */
export function packageInstallCommand(
  cwd: string
): { ok: true; command: InstallCommand } | { ok: false; error: string } {
  let manager: string | undefined
  try {
    const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8')) as {
      packageManager?: unknown
    }
    if (typeof pkg.packageManager === 'string')
      manager = pkg.packageManager.split('@')[0]?.trim() || undefined
  } catch {
    // No readable package.json: the lockfile decides.
  }
  if (manager) {
    const known = LOCKFILES.find(([, entry]) => entry.command === manager)
    if (known) return { ok: true, command: known[1] }
    return {
      ok: false,
      error: `${cwd} names the package manager "${manager}", which 876 cannot install with. Install the packages there yourself.`,
    }
  }
  const found = LOCKFILES.find(([file]) => existsSync(join(cwd, file)))
  if (found) return { ok: true, command: found[1] }
  return {
    ok: false,
    error: `${cwd} has no packageManager field and no lockfile, so 876 cannot tell how to install its packages. Install them there yourself.`,
  }
}

export const describeInstallCommand = (command: InstallCommand) =>
  [command.command, ...command.args].join(' ')

/** Launches installing packages now, for the daemon's status. */
const installing = new Map<string, { cwd: string; since: number }>()

export function installingPackages(): {
  executionId: string
  cwd: string
  since: number
}[] {
  return [...installing].map(([executionId, entry]) => ({
    executionId,
    ...entry,
  }))
}

/**
 * Runs one folder's install under the daemon's lock for that folder. A
 * launch that waited finds the packages there and does not install again.
 */
export async function withFolderInstallLock(
  cwd: string,
  lockDir: string,
  executionId: string | undefined,
  install: () => Promise<{ ok: boolean; error?: string }>
): Promise<{ ok: boolean; error?: string }> {
  const folder = resolve(cwd)
  const lock = join(
    lockDir,
    `install-${createHash('sha256').update(folder).digest('hex').slice(0, 16)}.lock`
  )
  await mkdir(lockDir, { recursive: true, mode: 0o700 })
  while (!(await acquireLock(lock))) await delay(500)
  const key = executionId ?? folder
  installing.set(key, { cwd: folder, since: Date.now() })
  try {
    if (existsSync(join(folder, 'node_modules'))) return { ok: true }
    return await install()
  } finally {
    installing.delete(key)
    await rm(lock, { force: true })
  }
}
