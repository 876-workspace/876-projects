import { mkdir, mkdtemp, rm, writeFile, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from './env.js'
import {
  buildChildEnv,
  launchAgent,
  runLaunchPreflight,
  type SpawnFn,
} from './launch.js'
import type { LaunchProjectsClient } from './projects.js'

let fixtureDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    fixtureDirs.map((dir) => rm(dir, { recursive: true, force: true }))
  )
  fixtureDirs = []
})

async function fixtureHome(): Promise<{
  homeDir: string
  binDir: string
  env: HostEnvironment
}> {
  const homeDir = await mkdtemp(join(tmpdir(), 'agent-runtime-launch-'))
  const binDir = join(homeDir, 'bin')
  await mkdir(binDir, { recursive: true })
  fixtureDirs.push(homeDir)
  return {
    homeDir,
    binDir,
    env: { homeDir, pathDirs: [binDir], platform: 'linux', pathSeparator: ':' },
  }
}

async function installBinary(binDir: string, name: string) {
  const path = join(binDir, name)
  await writeFile(path, '#!/bin/sh\nexit 0\n', { mode: 0o755 })
  await chmod(path, 0o755)
}

function stubProjects(): LaunchProjectsClient & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    createExecution: vi.fn(async () => {
      calls.push('createExecution')
      return { data: { id: 'agex_child' }, error: null }
    }),
    updateExecution: vi.fn(async (_id: string, input: { status: string }) => {
      calls.push(`updateExecution:${input.status}`)
      return { data: { id: 'agex_child' }, error: null }
    }),
    issueDelegationToken: vi.fn(async () => {
      calls.push('issueDelegationToken')
      return {
        data: { id: 'pjdt_1', token: 'pjdt_fresh', expiresAt: 999 },
        error: null,
      }
    }),
    revokeDelegationToken: vi.fn(async () => {
      calls.push('revokeDelegationToken')
      return { data: true, error: null }
    }),
  }
}

describe('runLaunchPreflight', () => {
  it('passes for an installed harness with registered MCP', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': { command: 'x' } } })
    )
    const preflight = await runLaunchPreflight(env, 'claude')
    expect(preflight.ok).toBe(true)
    expect(preflight.ensured).toBe(false)
  })

  it('fails when the harness is not installed', async () => {
    const { env } = await fixtureHome()
    const preflight = await runLaunchPreflight(env, 'cline')
    expect(preflight.ok).toBe(false)
    expect(preflight.steps[0]).toMatchObject({ name: 'installed', ok: false })
  })

  it('reconciles a missing registration with --ensure', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'gemini')
    const without = await runLaunchPreflight(env, 'gemini')
    expect(without.ok).toBe(false)
    const ensured = await runLaunchPreflight(env, 'gemini', { ensure: true })
    expect(ensured.ok).toBe(true)
    expect(ensured.ensured).toBe(true)
  })
})

describe('buildChildEnv', () => {
  it('strips orchestrator secrets and stale child vars, injects fresh ones', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        API_876_SECRET_KEY: 'orchestrator-secret',
        PROJECTS_INTERNAL_KEY: 'internal-secret',
        PROJECTS_DELEGATION_TOKEN: 'stale-token',
        PROJECTS_EXECUTION_ID: 'agex_parent',
        PROJECTS_API_URL: 'https://projects.example',
      },
      {
        PROJECTS_DELEGATION_TOKEN: 'pjdt_fresh',
        PROJECTS_EXECUTION_ID: 'agex_child',
      },
      { WORKER_VAR: '1' }
    )
    expect(error).toBeNull()
    expect(env.API_876_SECRET_KEY).toBeUndefined()
    expect(env.PROJECTS_INTERNAL_KEY).toBeUndefined()
    expect(env.PROJECTS_DELEGATION_TOKEN).toBe('pjdt_fresh')
    expect(env.PROJECTS_EXECUTION_ID).toBe('agex_child')
    expect(env.PROJECTS_API_URL).toBe('https://projects.example')
    expect(env.WORKER_VAR).toBe('1')
  })

  it('rejects --env overrides of reserved keys', () => {
    const { error } = buildChildEnv(
      { PATH: '/bin' },
      {},
      {
        PROJECTS_DELEGATION_TOKEN: 'smuggled',
      }
    )
    expect(error).toContain('reserved PROJECTS_DELEGATION_TOKEN')
  })
})

describe('launchAgent', () => {
  it('runs the tracked flow: create, running, token, spawn, completed, revoke', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "x"\n'
    )
    const projects = stubProjects()
    let seenEnv: Record<string, string> = {}
    const spawn: SpawnFn = vi.fn(async (_command, options) => {
      seenEnv = options.env
      return { exitCode: 0, signal: null, timedOut: false }
    })
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec', 'do work'],
        tracked: {
          runId: 'imprun_1',
          parentExecutionId: 'agex_0',
          issueId: 'iss_1',
        },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(true)
    expect(outcome.executionId).toBe('agex_child')
    expect(projects.calls).toEqual([
      'createExecution',
      'updateExecution:running',
      'issueDelegationToken',
      'updateExecution:completed',
      'revokeDelegationToken',
    ])
    expect(seenEnv.PROJECTS_DELEGATION_TOKEN).toBe('pjdt_fresh')
    expect(seenEnv.PROJECTS_RUN_ID).toBe('imprun_1')
    expect(seenEnv.PROJECTS_ISSUE_ID).toBe('iss_1')
  })

  it('marks the execution failed when the command exits nonzero', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "x"\n'
    )
    const projects = stubProjects()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn: async () => ({ exitCode: 3, signal: null, timedOut: false }),
      }
    )
    expect(outcome.ok).toBe(false)
    expect(outcome.exitCode).toBe(3)
    expect(projects.calls).toContain('updateExecution:failed')
    expect(projects.calls).toContain('revokeDelegationToken')
  })

  it('creates nothing when preflight fails', async () => {
    const { env } = await fixtureHome()
    const projects = stubProjects()
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'cline',
        command: ['cline'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(false)
    expect(projects.calls).toEqual([])
    expect(spawn).not.toHaveBeenCalled()
  })

  it('supports degraded untracked launches and dry runs', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': { command: 'x' } } })
    )
    const degraded = await launchAgent(
      env,
      { harnessId: 'claude', command: ['true'], tracked: null },
      { spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }) }
    )
    expect(degraded.ok).toBe(true)
    expect(degraded.degraded).toBe(true)
    expect(degraded.executionId).toBeNull()

    const projects = stubProjects()
    const dry = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: [],
        dryRun: true,
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn: vi.fn() }
    )
    expect(dry.ok).toBe(true)
    expect(dry.dryRun).toBe(true)
    expect(projects.calls).toEqual([])
  })

  it('fails the execution when token issuance fails', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': { command: 'x' } } })
    )
    const projects = stubProjects()
    projects.issueDelegationToken = vi.fn(async () => {
      projects.calls.push('issueDelegationToken')
      return { data: null, error: 'denied' }
    })
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['true'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(false)
    expect(outcome.error).toContain('delegation token')
    expect(projects.calls).toContain('updateExecution:failed')
    expect(spawn).not.toHaveBeenCalled()
  })

  it('surfaces reconcile failures as warnings without hiding them', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': { command: 'x' } } })
    )
    const projects = stubProjects()
    projects.updateExecution = vi.fn(async () => {
      projects.calls.push('updateExecution:failed-write')
      return { data: null, error: 'connection reset' }
    })
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['true'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
      }
    )
    expect(outcome.ok).toBe(true)
    expect(outcome.warnings.join('\n')).toContain('reconcile')
  })
})
