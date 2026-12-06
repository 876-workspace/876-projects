import { execFile as nodeExecFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { processStartTime } from '@876/projects/agent-lineage'

import { Costs } from './costs.js'
import { HeavyQueue } from './queue.js'
import {
  buildRemoteHeavyCommandArgv,
  inspectLocalRepoCommit,
  parseRemoteHeavyCommand,
  runRemoteHeavyJob,
  validateCommitSha,
  validateRemoteHeavyCommandSpec,
} from './remote-job.js'

const execFile = promisify(nodeExecFile)
const tempDirs: string[] = []

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFile('git', args, {
    cwd,
    timeout: 15_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })
  return stdout.trim()
}

async function setupDisposableGitRepos(scriptBody: string) {
  const root = await makeTempDir('876-remote-job-')
  const originDir = join(root, 'origin.git')
  const devDir = join(root, 'dev')
  const rootsDir = join(root, 'roots')
  const warmDir = join(rootsDir, 'sample-repo')
  const homeDir = join(root, 'home')
  await mkdir(originDir, { recursive: true })
  await mkdir(devDir, { recursive: true })
  await mkdir(rootsDir, { recursive: true })
  await mkdir(homeDir, { recursive: true })

  await git(['init', '--bare', '--initial-branch=main'], originDir)
  await git(['init', '-b', 'main'], devDir)
  await git(['remote', 'add', 'origin', originDir], devDir)

  await writeFile(
    join(devDir, 'package.json'),
    JSON.stringify({
      name: 'sample-repo',
      private: true,
      scripts: {
        typecheck: scriptBody,
        test: scriptBody,
        build: scriptBody,
      },
    })
  )
  await git(['add', 'package.json'], devDir)
  await git(
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.test',
      'commit',
      '-m',
      'initial commit',
    ],
    devDir
  )
  await git(['push', '-u', 'origin', 'main'], devDir)
  const commitSha = await git(['rev-parse', 'HEAD'], devDir)

  await git(['clone', originDir, warmDir], rootsDir)
  return { root, originDir, devDir, rootsDir, warmDir, homeDir, commitSha }
}

function makeQueue(
  homeDir: string,
  capacity: { availableMb: number; totalMb: number; cores: number; pressure: number }
) {
  const costs = new Costs(join(homeDir, 'costs.json'))
  return new HeavyQueue({
    costs,
    machine: () => 'remote-worker',
    capacity: async () => capacity,
    alive: async () => true,
  })
}

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('remote heavy command parsing and validation', () => {
  it('parses allowlisted root scripts and filtered forms', () => {
    expect(parseRemoteHeavyCommand(['pnpm', 'typecheck'])).toEqual({
      script: 'typecheck',
      workspaceFilter: null,
      targets: [],
    })
    expect(parseRemoteHeavyCommand(['pnpm', 'run', 'build'])).toEqual({
      script: 'build',
      workspaceFilter: null,
      targets: [],
    })
    expect(
      parseRemoteHeavyCommand([
        'pnpm',
        '--filter',
        './cli',
        'test',
        '--',
        'cli/src/heavy.test.ts:15',
      ])
    ).toEqual({
      script: 'test',
      workspaceFilter: './cli',
      targets: ['cli/src/heavy.test.ts:15'],
    })
    expect(
      parseRemoteHeavyCommand(['pnpm', '-F=@876/projects-cli', 'typecheck'])
    ).toEqual({
      script: 'typecheck',
      workspaceFilter: '@876/projects-cli',
      targets: [],
    })
    expect(parseRemoteHeavyCommand(['test', 'heavy'])).toEqual({
      script: 'test',
      workspaceFilter: null,
      targets: ['heavy'],
    })
    expect(
      buildRemoteHeavyCommandArgv({
        script: 'test',
        workspaceFilter: './cli',
        targets: ['heavy'],
      })
    ).toEqual(['pnpm', '--filter', './cli', 'test', '--', 'heavy'])
    expect(
      buildRemoteHeavyCommandArgv({
        script: 'build',
        workspaceFilter: null,
        targets: [],
      })
    ).toEqual(['pnpm', 'run', 'build'])
  })

  it.each([
    [],
    ['node', '-e', 'process.exit(0)'],
    ['sh', '-c', 'pnpm test'],
    ['bash', '-c', 'echo pwned'],
    ['pnpm', 'deploy'],
    ['pnpm', 'migrate'],
    ['pnpm', 'install'],
    ['pnpm', 'exec', 'node', '-e', '1'],
    ['pnpm', 'dlx', 'evil'],
    ['pnpm', 'typecheck:all'],
    ['pnpm', '--filter', '../other', 'test'],
    ['pnpm', '--filter', 'cli/../etc', 'test'],
    ['pnpm', '--filter', '/etc/passwd', 'test'],
    ['pnpm', '--filter', 'cli/.git', 'test'],
    ['pnpm', '--filter', '--eval', 'test'],
    ['pnpm', '--filter', 'cli;id', 'test'],
    ['pnpm', '--filter', 'cli$(whoami)', 'test'],
    ['pnpm', '--filter', 'cli', '--filter', 'sdk', 'test'],
    ['pnpm', 'test', '--config', 'evil.mjs'],
    ['pnpm', 'test', '../escape'],
    ['pnpm', 'test', '.git/HEAD'],
    ['pnpm', 'test', 'foo|bar'],
    ['pnpm', 'test', 'foo\nbar'],
    ['pnpm', 'build', 'extra-arg'],
    ['pnpm', 'typecheck', 'extra-arg'],
  ])('rejects disallowed or unsafe command %j', (...command) => {
    expect(() => parseRemoteHeavyCommand(command)).toThrow()
  })

  it('validates SHAs and rejects malformed hashes or non-test targets', () => {
    const validSha = 'A'.repeat(40)
    expect(validateCommitSha(validSha)).toBe('a'.repeat(40))
    expect(() => validateCommitSha('deadbeef')).toThrow()
    expect(() => validateCommitSha('g'.repeat(40))).toThrow()
    expect(() =>
      validateRemoteHeavyCommandSpec({
        script: 'build',
        targets: ['foo'],
      })
    ).toThrow()
  })
})

describe('inspectLocalRepoCommit', () => {
  it('resolves pushed HEAD and rejects unpushed local commits', async () => {
    const { devDir, originDir, commitSha } = await setupDisposableGitRepos(
      'node -e "process.exit(0)"'
    )
    expect(await inspectLocalRepoCommit(devDir)).toEqual({
      repoRoot: devDir,
      repositoryUrl: originDir,
      commitSha,
    })
    expect(await inspectLocalRepoCommit(devDir, commitSha.slice(0, 12))).toEqual({
      repoRoot: devDir,
      repositoryUrl: originDir,
      commitSha,
    })

    await writeFile(join(devDir, 'unpushed.txt'), 'local only')
    await git(['add', 'unpushed.txt'], devDir)
    await git(
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        'commit',
        '-m',
        'local only commit',
      ],
      devDir
    )
    await expect(inspectLocalRepoCommit(devDir)).rejects.toThrow(
      /does not exist on remote origin/
    )
    await expect(
      inspectLocalRepoCommit(devDir, 'HEAD;rm -rf /')
    ).rejects.toThrow(/Invalid --commit SHA/)
  }, 15_000)
})

describe('runRemoteHeavyJob', () => {
  it('executes in an isolated detached worktree under HeavyQueue and cleans up', async () => {
    const { originDir, rootsDir, warmDir, homeDir, commitSha } =
      await setupDisposableGitRepos(
        'node -e "console.log(process.env.EIGHT76_HEAVY_ACTIVE + \'|\' + process.cwd())"'
      )
    const queue = makeQueue(homeDir, {
      availableMb: 4096,
      totalMb: 8192,
      cores: 4,
      pressure: 0,
    })
    let startedCalled = false
    const worktreesDir = join(homeDir, '.876', 'worktrees')

    try {
      const outcome = await runRemoteHeavyJob(
        {
          id: 'dcmd_happy',
          repositoryUrl: originDir,
          commitSha,
          script: 'test',
          key: 'sample:test',
          timeoutMs: 30_000,
        },
        {
          homeDir,
          queue,
          roots: [rootsDir],
          worktreesDir,
          onStarted: () => {
            startedCalled = true
          },
        }
      )

      expect(startedCalled).toBe(true)
      expect(outcome).toMatchObject({
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        worktreeRemoved: true,
      })
      expect(outcome.outputTail).toContain(`1|${worktreesDir}`)
      expect(outcome.outputTail).not.toContain(`1|${warmDir}`)
      expect(await git(['worktree', 'list'], warmDir)).not.toContain('worktrees')
      expect(await git(['status', '--porcelain'], warmDir)).toBe('')
    } finally {
      await queue.stop()
    }
  }, 20_000)

  it('rejects unpushed local commits present only in the warm checkout', async () => {
    const { originDir, rootsDir, warmDir, homeDir } =
      await setupDisposableGitRepos('node -e "process.exit(0)"')
    await writeFile(join(warmDir, 'local.txt'), 'unpushed')
    await git(['add', 'local.txt'], warmDir)
    await git(
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        'commit',
        '-m',
        'unpushed in warm checkout',
      ],
      warmDir
    )
    const unpushedSha = await git(['rev-parse', 'HEAD'], warmDir)
    const queue = makeQueue(homeDir, {
      availableMb: 4096,
      totalMb: 8192,
      cores: 4,
      pressure: 0,
    })

    try {
      const outcome = await runRemoteHeavyJob(
        {
          id: 'dcmd_unpushed',
          repositoryUrl: originDir,
          commitSha: unpushedSha,
          script: 'test',
          key: 'sample:test',
        },
        {
          homeDir,
          queue,
          roots: [rootsDir],
        }
      )
      expect(outcome).toMatchObject({
        status: 'failed',
        exitCode: 1,
        busy: false,
        worktreeRemoved: true,
        error: expect.stringContaining('does not exist on remote origin'),
      })
    } finally {
      await queue.stop()
    }
  }, 20_000)

  it('bounds output tail, preserves exit codes, and removes worktree on script failure', async () => {
    const { originDir, rootsDir, warmDir, homeDir, commitSha } =
      await setupDisposableGitRepos(
        'node -e "console.log(\'HEAD_\' + \'x\'.repeat(900) + \'_TAIL\'); process.exit(19)"'
      )
    const queue = makeQueue(homeDir, {
      availableMb: 6144,
      totalMb: 8192,
      cores: 4,
      pressure: 0,
    })
    const worktreesDir = join(homeDir, '.876', 'worktrees')

    try {
      const outcome = await runRemoteHeavyJob(
        {
          id: 'dcmd_fail',
          repositoryUrl: originDir,
          commitSha,
          script: 'build',
          key: 'sample:build',
          timeoutMs: 30_000,
        },
        {
          homeDir,
          queue,
          roots: [rootsDir],
          worktreesDir,
          outputTailLimit: 512,
        }
      )
      expect(outcome.status).toBe('failed')
      expect(outcome.exitCode).toBe(19)
      expect(outcome.worktreeRemoved).toBe(true)
      expect(outcome.outputTail.length).toBeLessThanOrEqual(512)
      expect(outcome.outputTail).toContain('_TAIL')
      expect(outcome.outputTail).not.toContain('HEAD_')
      expect(await git(['worktree', 'list'], warmDir)).not.toContain('worktrees')
    } finally {
      await queue.stop()
    }
  }, 20_000)

  it('waits for a heavy slot and admits under memory pressure when the slot opens', async () => {
    const { originDir, rootsDir, homeDir, commitSha } =
      await setupDisposableGitRepos('node -e "process.exit(0)"')
    const queue = makeQueue(homeDir, {
      availableMb: 0,
      totalMb: 8192,
      cores: 2,
      pressure: 90,
    })
    const worktreesDir = join(homeDir, '.876', 'worktrees')
    const controller = new AbortController()

    try {
      const ownerStartTime = (await processStartTime(process.pid))!
      const holder = await queue.enqueue({
        jobClass: 'check',
        key: 'slot-holder',
        ownerPid: process.pid,
        ownerStartTime,
      })
      const running = runRemoteHeavyJob(
        {
          id: 'dcmd_wait',
          repositoryUrl: originDir,
          commitSha,
          script: 'typecheck',
          key: 'sample:check',
        },
        {
          homeDir,
          queue,
          roots: [rootsDir],
          worktreesDir,
          signal: controller.signal,
          waitPollMs: 30,
        }
      )
      try {
        await vi.waitFor(() => {
          expect(queue.snapshot()).toContainEqual(expect.objectContaining({
            key: 'sample:check',
            state: 'queued',
            reason: expect.stringContaining('limit 1'),
          }))
        })
        expect(existsSync(worktreesDir)).toBe(false)
        await queue.finish(holder.id)
        expect(await running).toMatchObject({
          status: 'succeeded',
          exitCode: 0,
          worktreeRemoved: true,
        })
      } finally {
        controller.abort()
        await running
      }
    } finally {
      await queue.stop()
    }
  }, 20_000)

  it('terminates running job processes and cleans up worktree on abort', async () => {
    const { originDir, rootsDir, warmDir, homeDir, commitSha } =
      await setupDisposableGitRepos('node -e "setInterval(() => {}, 1000)"')
    const queue = makeQueue(homeDir, {
      availableMb: 4096,
      totalMb: 8192,
      cores: 4,
      pressure: 0,
    })
    const controller = new AbortController()

    try {
      const outcomePromise = runRemoteHeavyJob(
        {
          id: 'dcmd_abort',
          repositoryUrl: originDir,
          commitSha,
          script: 'test',
          key: 'sample:test',
          timeoutMs: 30_000,
        },
        {
          homeDir,
          queue,
          roots: [rootsDir],
          signal: controller.signal,
          onStarted: () => {
            setTimeout(() => controller.abort(), 150)
          },
        }
      )
      const outcome = await outcomePromise
      expect(outcome).toMatchObject({
        status: 'cancelled',
        exitCode: 130,
        busy: false,
        worktreeRemoved: true,
      })
      expect(await git(['worktree', 'list'], warmDir)).not.toContain('worktrees')
    } finally {
      await queue.stop()
    }
  }, 20_000)

  it('always removes worktree in finally even when dependency install fails', async () => {
    const root = await makeTempDir('876-remote-lockfail-')
    const originDir = join(root, 'origin.git')
    const devDir = join(root, 'dev')
    const rootsDir = join(root, 'roots')
    const warmDir = join(rootsDir, 'lockfail-repo')
    const homeDir = join(root, 'home')
    await mkdir(originDir, { recursive: true })
    await mkdir(devDir, { recursive: true })
    await mkdir(rootsDir, { recursive: true })
    await mkdir(homeDir, { recursive: true })
    await git(['init', '--bare', '--initial-branch=main'], originDir)
    await git(['init', '-b', 'main'], devDir)
    await git(['remote', 'add', 'origin', originDir], devDir)
    await writeFile(
      join(devDir, 'package.json'),
      JSON.stringify({
        name: 'lockfail-repo',
        private: true,
        scripts: { test: 'node -e "process.exit(0)"' },
      })
    )
    await writeFile(join(devDir, 'pnpm-lock.yaml'), 'corrupt: [invalid lockfile')
    await git(['add', 'package.json', 'pnpm-lock.yaml'], devDir)
    await git(
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        'commit',
        '-m',
        'broken lockfile',
      ],
      devDir
    )
    await git(['push', '-u', 'origin', 'main'], devDir)
    const commitSha = await git(['rev-parse', 'HEAD'], devDir)
    await git(['clone', originDir, warmDir], rootsDir)
    const queue = makeQueue(homeDir, {
      availableMb: 4096,
      totalMb: 8192,
      cores: 4,
      pressure: 0,
    })

    try {
      const outcome = await runRemoteHeavyJob(
        {
          id: 'dcmd_lockfail',
          repositoryUrl: originDir,
          commitSha,
          script: 'test',
          key: 'lockfail:test',
        },
        { homeDir, queue, roots: [rootsDir] }
      )
      expect(outcome.status).toBe('failed')
      expect(outcome.exitCode).not.toBe(0)
      expect(outcome.worktreeRemoved).toBe(true)
      expect(await git(['worktree', 'list'], warmDir)).not.toContain('worktrees')
    } finally {
      await queue.stop()
    }
  }, 20_000)
})
