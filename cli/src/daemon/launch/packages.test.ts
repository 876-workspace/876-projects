import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  installingPackages,
  packageInstallCommand,
  packageStep,
  withFolderInstallLock,
} from './packages.js'

describe('packageStep', () => {
  it.each([
    // [needs packages, setting, flag, step]
    [true, 'install', undefined, 'install'],
    [true, 'ask', undefined, 'ask'],
    [true, 'skip', undefined, 'skip'],
    [false, 'install', undefined, 'none'],
    [false, 'ask', undefined, 'none'],
    [false, 'skip', undefined, 'none'],
    [true, 'ask', true, 'install'],
    [true, 'skip', true, 'install'],
    [true, 'install', false, 'skip'],
    [false, 'ask', true, 'none'],
  ] as const)(
    'needs %s, setting %s, flag %s: %s',
    (needsPackages, setting, flag, step) => {
      expect(
        packageStep({
          needsPackages,
          setting,
          ...(flag !== undefined ? { flag } : {}),
        })
      ).toBe(step)
    }
  )
})

describe('packageInstallCommand', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'packages-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('reads the packageManager field before the lockfile', async () => {
    await writeFile(
      join(dir, 'package.json'),
      JSON.stringify({ packageManager: 'yarn@4.1.0' })
    )
    await writeFile(join(dir, 'pnpm-lock.yaml'), '')
    expect(packageInstallCommand(dir)).toEqual({
      ok: true,
      command: { command: 'yarn', args: ['install', '--frozen-lockfile'] },
    })
  })

  it('falls back to the lockfile', async () => {
    await writeFile(join(dir, 'package.json'), '{}')
    await writeFile(join(dir, 'package-lock.json'), '{}')
    expect(packageInstallCommand(dir)).toEqual({
      ok: true,
      command: { command: 'npm', args: ['ci'] },
    })
  })

  it('refuses with the reason when neither names one', async () => {
    await writeFile(join(dir, 'package.json'), '{}')
    const result = packageInstallCommand(dir)
    expect(result.ok).toBe(false)
    if (!result.ok)
      expect(result.error).toContain('no packageManager field and no lockfile')
  })
})

describe('withFolderInstallLock', () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'packages-lock-'))
  })
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it('installs once for two launches in one folder and shows it while it runs', async () => {
    const folder = join(dir, 'repo')
    await mkdir(folder)
    let runs = 0
    let seen: string[] = []
    const install = async () => {
      runs++
      seen = installingPackages().map((entry) => entry.executionId)
      await new Promise((done) => setTimeout(done, 50))
      await mkdir(join(folder, 'node_modules'))
      return { ok: true }
    }
    const [first, second] = await Promise.all([
      withFolderInstallLock(folder, join(dir, 'locks'), 'exe_1', install),
      withFolderInstallLock(folder, join(dir, 'locks'), 'exe_2', install),
    ])
    expect(first.ok && second.ok).toBe(true)
    expect(runs).toBe(1)
    expect(seen).toHaveLength(1)
    expect(installingPackages()).toEqual([])
  })
})
