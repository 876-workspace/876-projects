import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { OVERLAP_WARNING, prepareWorkspace } from './workspace.js'

const git = promisify(execFile)

describe('prepareWorkspace', () => {
  let root: string
  let repo: string
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'workspace-'))
    repo = join(root, 'repo')
    await mkdir(repo)
    await git('git', ['init', '-b', 'main'], { cwd: repo })
    await writeFile(join(repo, 'a.txt'), 'a\n')
    await git('git', ['add', '.'], { cwd: repo })
    await git(
      'git',
      [
        '-c',
        'user.name=F',
        '-c',
        'user.email=f@example.test',
        'commit',
        '-m',
        'init',
      ],
      { cwd: repo }
    )
  })
  afterEach(() => rm(root, { recursive: true, force: true }))

  const base = () => ({
    executionId: 'exec_1',
    cwd: repo,
    isolated: false,
    installDeps: true,
    otherCwds: [] as string[],
    homeDir: root,
    env: { HOME: root, PATH: process.env.PATH },
  })

  it('keeps the folder unchanged without a worktree and without overlap', async () => {
    expect(await prepareWorkspace(base())).toEqual({
      ok: true,
      cwd: repo,
      createdWorktree: false,
      warnings: [],
    })
  })

  it('warns when another execution uses the same checkout', async () => {
    const result = await prepareWorkspace({ ...base(), otherCwds: [repo] })
    expect(result).toMatchObject({ ok: true, warnings: [OVERLAP_WARNING] })
  })

  it('creates an owned worktree and does not warn about overlap', async () => {
    const result = await prepareWorkspace({
      ...base(),
      isolated: true,
      otherCwds: [repo],
    })
    expect(result).toMatchObject({
      ok: true,
      createdWorktree: true,
      warnings: [],
    })
    if (!result.ok) return
    expect(result.cwd).not.toBe(repo)
    const owned = await readFile(
      join(root, '.876', 'daemon', 'owned-worktrees.json'),
      'utf8'
    ).catch(() => '')
    expect(owned).toContain('exec_1')
  })

  it('reports a failed worktree as an error', async () => {
    const result = await prepareWorkspace({
      ...base(),
      isolated: true,
      cwd: join(root, 'missing'),
    })
    expect(result.ok).toBe(false)
  })
})
