import { execFile } from 'node:child_process'
import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import {
  inspectGitHooks,
  installGitHooks,
  PRE_PUSH_HOOK,
  PREPARE_COMMIT_MSG_HOOK,
} from './git-hooks'
import { parseTrailers } from './provenance'

const execFileAsync = promisify(execFile)

describe('git hook scripts', () => {
  it('stamps worker commits and skips humans', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-githooks-'))
    const hook = join(dir, 'prepare-commit-msg')
    await writeFile(hook, PREPARE_COMMIT_MSG_HOOK, { mode: 0o755 })
    // Fake 876-broker on PATH reporting admission state.
    const bin = join(dir, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, '876-broker'),
      '#!/bin/sh\necho "repair_required:observer-degraded"\n',
      { mode: 0o755 }
    )
    const msg = join(dir, 'COMMIT_EDITMSG')
    await writeFile(msg, 'feat: x\n')
    await execFileAsync('sh', [hook, msg], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH']}`,
        PROJECTS_EXECUTION_ID: 'agex_1',
      },
    })
    const stamped = await readFile(msg, 'utf8')
    expect(parseTrailers(stamped)).toEqual({
      executionId: 'agex_1',
      admission: 'repair_required:observer-degraded',
    })
    // Idempotent on amend.
    await execFileAsync('sh', [hook, msg], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH']}`,
        PROJECTS_EXECUTION_ID: 'agex_1',
      },
    })
    expect(await readFile(msg, 'utf8')).toBe(stamped)
    // No execution env: untouched.
    const human = join(dir, 'HUMAN')
    await writeFile(human, 'docs: y\n')
    const humanEnv: Record<string, string | undefined> = {
      ...process.env,
      PATH: `${bin}:${process.env['PATH']}`,
    }
    delete humanEnv['PROJECTS_EXECUTION_ID']
    await execFileAsync('sh', [hook, human], { env: humanEnv })
    expect(await readFile(human, 'utf8')).toBe('docs: y\n')
  })

  it('warns but never blocks on push', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-githooks-'))
    const hook = join(dir, 'pre-push')
    await writeFile(hook, PRE_PUSH_HOOK, { mode: 0o755 })
    const bin = join(dir, 'bin')
    await mkdir(bin, { recursive: true })
    await writeFile(
      join(bin, '876-broker'),
      '#!/bin/sh\necho "repair_required:observer-degraded"\n',
      { mode: 0o755 }
    )
    const warned = await execFileAsync('sh', [hook], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH']}`,
        PROJECTS_EXECUTION_ID: 'agex_1',
      },
    })
    expect(warned.stderr).toContain('876 warning')
    // A bare state without a covering segment warns: only aseg_* is quiet.
    await writeFile(
      join(bin, '876-broker'),
      '#!/bin/sh\necho "admitted:harness-version-uncertified"\n',
      { mode: 0o755 }
    )
    const stateless = await execFileAsync('sh', [hook], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH']}`,
        PROJECTS_EXECUTION_ID: 'agex_1',
      },
    })
    expect(stateless.stderr).toContain('876 warning')
    await writeFile(join(bin, '876-broker'), '#!/bin/sh\necho "aseg_1"\n', {
      mode: 0o755,
    })
    const quiet = await execFileAsync('sh', [hook], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env['PATH']}`,
        PROJECTS_EXECUTION_ID: 'agex_1',
      },
    })
    expect(quiet.stderr).toBe('')
  })
})

describe('installGitHooks', () => {
  it('installs, upgrades, and refuses foreign hooks', async () => {
    const repo = await mkdtemp(join(tmpdir(), 'live-githooks-'))
    await mkdir(join(repo, '.git', 'hooks'), { recursive: true })
    const first = await installGitHooks(repo)
    expect(first.every((result) => result.ok)).toBe(true)
    expect(first.every((result) => result.ok && result.changed)).toBe(true)
    const second = await installGitHooks(repo)
    expect(second.every((result) => result.ok && !result.changed)).toBe(true)

    const foreign = join(repo, '.git', 'hooks', 'pre-push')
    await writeFile(foreign, '#!/bin/sh\necho foreign\n')
    const refused = await installGitHooks(repo)
    const prePush = refused.find((result) => result.path === foreign)
    expect(prePush?.ok).toBe(false)
    expect(await readFile(foreign, 'utf8')).toBe('#!/bin/sh\necho foreign\n')

    const inspected = await inspectGitHooks(repo)
    expect(inspected['prepare-commit-msg'].state).toBe('current')
    expect(inspected['pre-push'].state).toBe('foreign')
  })
})
