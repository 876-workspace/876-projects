import { mkdir, mkdtemp, rm, writeFile, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ChildProcess, spawn as nodeSpawn } from 'node:child_process'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from './env.js'
import {
  defaultSpawn,
  forwardCodexMcpEnv,
  launchAgent,
  runLaunchPreflight,
  type SpawnFn,
} from './launch.js'
import { probeHarnessVersion } from './daemon/preflight.js'
import { buildChildEnv, CHILD_SCOPED_VARS } from './daemon/child-env.js'
import type { LaunchProjectsClient } from './projects.js'
import { canonicalEntry } from './registration.js'
import { buildHarnessCommand } from './harnesses/command.js'

let fixtureDirs: string[] = []

vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:child_process')>()),
  spawn: vi.fn(),
}))

afterEach(async () => {
  vi.useRealTimers()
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
    finalReport: vi.fn(async () => ({
      data: { result: 'completed' },
      error: null,
    })),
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
    registerObserver: vi.fn(async () => {
      calls.push('registerObserver')
      return { data: { id: 'rtobs_child' }, error: null }
    }),
    mintObserverCredential: vi.fn(async () => {
      calls.push('mintObserverCredential')
      return {
        data: { id: 'rtcred_1', token: 'pjrt_child', expiresAt: 999 },
        error: null,
      }
    }),
    revokeObserverCredential: vi.fn(async () => {
      calls.push('revokeObserverCredential')
      return { data: true, error: null }
    }),
    runtimeOtlpEndpoint: () =>
      'http://localhost:4030/v1/organizations/org_1/runtime/otlp',
  }
}

describe('catalog launch identity', () => {
  it.each([
    ['copilot', 'github-copilot'],
    ['droid', 'factory-droid'],
    ['qwen', 'qwen-code'],
    ['kilo', 'kilo-code'],
    ['warp', 'warp-agent'],
    ['agy', 'antigravity'],
    ['muse', 'muse-code'],
  ] as const)(
    'records %s under its canonical catalog key %s',
    async (id, key) => {
      const { binDir, env } = await fixtureHome()
      const command = buildHarnessCommand(id, 'Fix auth')
      await installBinary(binDir, command[0]!)
      const projects = stubProjects()
      const outcome = await launchAgent(
        env,
        {
          harnessId: id,
          command,
          tracked: {
            runId: 'imprun_1',
            parentExecutionId: 'agex_0',
            issueId: 'PROJ-64',
            externalSessionId: 'native-child',
          },
        },
        {
          projects,
          probeVersion: async () => null,
          spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
        }
      )
      expect(outcome.ok).toBe(true)
      expect(projects.createExecution).toHaveBeenCalledWith(
        'imprun_1',
        expect.objectContaining({ harnessKey: key })
      )
      expect(projects.registerObserver).toHaveBeenCalledWith(
        expect.objectContaining({ harnessKey: key })
      )
    }
  )
})

describe('session title on registration', () => {
  it('sends the explicit --title as the execution sessionTitle', async () => {
    const { binDir, env } = await fixtureHome()
    const command = buildHarnessCommand('qwen', 'Fix auth')
    await installBinary(binDir, command[0]!)
    const projects = stubProjects()
    await launchAgent(
      env,
      {
        harnessId: 'qwen',
        command,
        tracked: {
          runId: 'imprun_1',
          parentExecutionId: 'agex_0',
          issueId: 'PROJ-64',
          title: 'Fix auth',
        },
      },
      {
        projects,
        probeVersion: async () => null,
        spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
      }
    )
    expect(projects.createExecution).toHaveBeenCalledWith(
      'imprun_1',
      expect.objectContaining({ sessionTitle: 'Fix auth' })
    )
  })
})

describe('runLaunchPreflight', () => {
  it('passes for an installed harness with registered MCP', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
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
    await installBinary(binDir, 'agy')
    const without = await runLaunchPreflight(env, 'agy')
    expect(without.ok).toBe(false)
    const ensured = await runLaunchPreflight(env, 'agy', { ensure: true })
    expect(ensured.ok).toBe(true)
    expect(ensured.ensured).toBe(true)
  })

  it('reconciles a missing Antigravity registration with --ensure', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    const without = await runLaunchPreflight(env, 'agy')
    expect(without.ok).toBe(false)
    const ensured = await runLaunchPreflight(env, 'agy', { ensure: true })
    expect(ensured.ok).toBe(true)
    expect(ensured.ensured).toBe(true)
  })

  it('reports the probed harness version and telemetry method', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const preflight = await runLaunchPreflight(env, 'claude', {
      probeVersion: async () => '1.2.3',
    })
    expect(preflight.ok).toBe(true)
    expect(preflight.harnessVersion).toBe('1.2.3')
    expect(preflight.steps).toContainEqual(
      expect.objectContaining({ name: 'installed', ok: true })
    )
    expect(preflight.steps).toContainEqual({
      name: 'telemetry',
      ok: true,
      detail: expect.stringContaining('otlp-env'),
    })
  })

  it('leaves the version null when the probe finds nothing', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const preflight = await runLaunchPreflight(env, 'claude', {
      probeVersion: async () => null,
    })
    expect(preflight.ok).toBe(true)
    expect(preflight.harnessVersion).toBeNull()
  })
})

describe('buildChildEnv', () => {
  it('removes every inherited execution identity and grant in degraded mode', () => {
    const inherited = Object.fromEntries(
      CHILD_SCOPED_VARS.map((key) => [key, 'parent'])
    )
    expect(buildChildEnv({ ...inherited, PATH: '/bin' }, {})).toEqual({
      env: { PATH: '/bin' },
      error: null,
    })
    for (const key of CHILD_SCOPED_VARS)
      expect(buildChildEnv({}, {}, { [key]: 'parent' }).error).toContain(
        `reserved ${key}`
      )
  })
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

  it('never inherits orchestrator telemetry endpoints or observer grants', () => {
    const { env, error } = buildChildEnv(
      {
        PATH: '/bin',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: 'https://orchestrator/otlp',
        OTEL_EXPORTER_OTLP_HEADERS: 'authorization=Bearer parent',
        PROJECTS_OBSERVER_CREDENTIAL: 'stale-credential',
        PROJECTS_OBSERVER_ID: 'stale-observer',
      },
      {
        PROJECTS_OBSERVER_CREDENTIAL: 'pjrt_fresh',
        OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects/otlp',
      }
    )
    expect(error).toBeNull()
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe('https://projects/otlp')
    expect(env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBeUndefined()
    expect(env.OTEL_EXPORTER_OTLP_HEADERS).toBeUndefined()
    expect(env.PROJECTS_OBSERVER_CREDENTIAL).toBe('pjrt_fresh')
    expect(env.PROJECTS_OBSERVER_ID).toBeUndefined()
  })

  it('allows --env to override managed telemetry vars for diagnostics', () => {
    const { env, error } = buildChildEnv(
      { PATH: '/bin' },
      { OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'https://projects/otlp' },
      { OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: 'http://localhost:4318/v1/logs' }
    )
    expect(error).toBeNull()
    expect(env.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe(
      'http://localhost:4318/v1/logs'
    )
  })
})

describe('launchAgent', () => {
  it('returns a structured failure code without starting an absent harness', async () => {
    const { env } = await fixtureHome()
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'agy',
        command: ['agy', '--print', 'work'],
        delegation: {
          taskId: 'task_1',
          briefId: 'brief_1',
          harness: 'agy',
          access: 'standard',
        },
        tracked: { runId: 'run_1', parentExecutionId: 'parent' },
      },
      { projects: stubProjects(), spawn }
    )
    expect(outcome.code).toBe('HARNESS_NOT_INSTALLED')
    expect(spawn).not.toHaveBeenCalled()
  })
  it('returns MCP_UNAVAILABLE before starting a structured worker without MCP', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec', 'work'],
        ensure: false,
        delegation: {
          taskId: 'task_1',
          briefId: 'brief_1',
          harness: 'codex',
          access: 'standard',
        },
        tracked: { runId: 'run_1', parentExecutionId: 'parent' },
      },
      { projects: stubProjects(), spawn }
    )
    expect(outcome.code).toBe('MCP_UNAVAILABLE')
    expect(spawn).not.toHaveBeenCalled()
  })
  it('attempts both credential revocations when reconciliation and token revocation throw', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const projects = stubProjects()
    projects.updateExecution = vi.fn(async (_id, input) => {
      if (input.status !== 'running') throw new Error('reconcile unavailable')
      return { data: { id: 'agex_child' }, error: null }
    })
    projects.revokeDelegationToken = vi.fn(async () => {
      throw new Error('revoke unavailable')
    })
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['claude', 'work'],
        tracked: { runId: 'run_1', parentExecutionId: 'parent' },
      },
      {
        projects,
        spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
      }
    )
    expect(projects.revokeDelegationToken).toHaveBeenCalledWith('pjdt_1')
    expect(projects.revokeObserverCredential).toHaveBeenCalledWith('rtcred_1')
    expect(outcome.warnings.join(' ')).toContain('reconcile unavailable')
    expect(outcome.warnings.join(' ')).toContain('revoke unavailable')
  })
  it('records structured model and effort instead of parsing command flags', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    const projects = stubProjects()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'agy',
        command: ['agy', '--print', 'work', '--model', 'other'],
        delegation: {
          taskId: 'task_1',
          briefId: 'brief_1',
          harness: 'agy',
          model: 'requested',
          effort: 'high',
          access: 'standard',
        },
        tracked: {
          runId: 'run_1',
          parentExecutionId: 'parent',
          issueId: 'PROJ-75',
        },
      },
      {
        projects,
        spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
      }
    )
    expect(outcome.ok).toBe(true)
    expect(projects.createExecution).toHaveBeenCalledWith(
      'run_1',
      expect.objectContaining({
        rawModelIdentifier: 'requested',
        rawReasoningEffort: 'high',
      })
    )
  })
  it.each(['invalid-env', 'spawn-throws'])(
    'cleans up a tracked launch when %s',
    async (failure) => {
      const { homeDir, env } = await fixtureHome()
      await writeFile(
        join(homeDir, '.claude.json'),
        JSON.stringify({
          mcpServers: { '876-projects': canonicalEntry(false) },
        })
      )
      const projects = stubProjects()
      const spawn = vi.fn(async () => {
        throw new Error('spawn rejected')
      })
      const outcome = await launchAgent(
        env,
        {
          harnessId: 'claude',
          command: ['true'],
          tracked: {
            runId: 'imprun_1',
            parentExecutionId: 'agex_0',
            taskId: 'itask_1',
          },
          extraEnv:
            failure === 'invalid-env'
              ? { PROJECTS_EXECUTION_ID: 'override' }
              : {},
        },
        { projects, spawn }
      )
      expect(outcome.ok).toBe(false)
      if (failure === 'invalid-env') {
        expect(outcome.error).toContain('reserved PROJECTS_EXECUTION_ID')
        expect(projects.calls).toEqual([])
        expect(spawn).not.toHaveBeenCalled()
      } else {
        expect(outcome.error).toBe('spawn rejected')
        expect(projects.createExecution).toHaveBeenCalledWith(
          'imprun_1',
          expect.objectContaining({ taskId: 'itask_1' })
        )
        expect(projects.updateExecution).toHaveBeenLastCalledWith(
          'agex_child',
          expect.objectContaining({
            status: 'failed',
            terminationReason: 'spawn rejected',
          })
        )
        expect(projects.revokeDelegationToken).toHaveBeenCalledWith('pjdt_1')
      }
    }
  )
  it.each(['--print', '-p', '--prompt='])(
    'tracks agy prompt %s with trailing identity flags',
    async (flag) => {
      const { binDir, env } = await fixtureHome()
      await installBinary(binDir, 'agy')
      const projects = stubProjects()
      const promptArgs = flag.endsWith('=')
        ? [`${flag}do work`]
        : [flag, 'do work']
      const spawn: SpawnFn = vi.fn(async (command) => {
        expect(command.slice(-4)).toEqual([
          '--model',
          'gemini-actual',
          '--effort',
          'xhigh',
        ])
        expect(command[flag.endsWith('=') ? 1 : 2]).toContain(
          'issue PROJ-63 with comments'
        )
        expect(command[flag.endsWith('=') ? 1 : 2]).toContain('do work')
        return { exitCode: 0, signal: null, timedOut: false }
      })
      const outcome = await launchAgent(
        env,
        {
          harnessId: 'agy',
          command: [
            'agy',
            ...promptArgs,
            '--model',
            'gemini-actual',
            '--effort',
            'xhigh',
          ],
          tracked: {
            runId: 'imprun_1',
            parentExecutionId: 'agex_0',
            issueId: 'PROJ-63',
          },
        },
        { projects, spawn }
      )
      expect(outcome.ok).toBe(true)
      expect(spawn).toHaveBeenCalledOnce()
      expect(projects.createExecution).toHaveBeenCalledWith(
        'imprun_1',
        expect.objectContaining({
          rawModelIdentifier: 'gemini-actual',
          rawReasoningEffort: 'xhigh',
        })
      )
    }
  )

  it('runs the tracked flow: create, running, token, spawn, completed, revoke', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    )
    const projects = stubProjects()
    let seenEnv: Record<string, string> = {}
    const spawn: SpawnFn = vi.fn(async (command, options) => {
      expect(command.at(-1)).toContain('issue iss_1 with comments')
      expect(command.at(-1)).toContain('do work')
      seenEnv = options.env
      return { exitCode: 0, signal: null, timedOut: false }
    })
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: [
          'codex',
          'exec',
          '-m',
          'model-test',
          '-c',
          'model_reasoning_effort=high',
          'do work',
        ],
        tracked: {
          runId: 'imprun_1',
          parentExecutionId: 'agex_0',
          issueId: 'iss_1',
          externalSessionId: 'native-child-session',
        },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(true)
    expect(outcome.executionId).toBe('agex_child')
    expect(spawn).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ ignoreStdin: true })
    )
    expect(projects.createExecution).toHaveBeenCalledWith(
      'imprun_1',
      expect.objectContaining({
        issueId: 'iss_1',
        rawModelIdentifier: 'model-test',
        rawReasoningEffort: 'high',
      })
    )
    expect(projects.calls).toEqual([
      'createExecution',
      'updateExecution:running',
      'issueDelegationToken',
      'registerObserver',
      'mintObserverCredential',
      'updateExecution:completed',
      'revokeDelegationToken',
      'revokeObserverCredential',
    ])
    expect(seenEnv.PROJECTS_DELEGATION_TOKEN).toBe('pjdt_fresh')
    expect(seenEnv.PROJECTS_RUN_ID).toBe('imprun_1')
    expect(seenEnv.INIT_CWD).toBe(process.cwd())
    expect(seenEnv.PROJECTS_ISSUE_ID).toBe('iss_1')
    expect(seenEnv.PROJECTS_OBSERVER_ID).toBe('rtobs_child')
    expect(seenEnv.PROJECTS_OBSERVER_CREDENTIAL).toBe('pjrt_child')
    expect(seenEnv.PROJECTS_EXTERNAL_SESSION_ID).toBe('native-child-session')
    // codex needs a config file the launcher never edits: no OTEL env.
    expect(seenEnv.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBeUndefined()
  })

  it('does not silently discard an assigned issue when creation fails', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    )
    const projects = stubProjects()
    vi.mocked(projects.createExecution).mockImplementationOnce(async () => ({
      data: null,
      error: 'The request could not be processed.',
    }))
    const spawn: SpawnFn = vi.fn(async () => ({
      exitCode: 0,
      signal: null,
      timedOut: false,
    }))
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: [
          'codex',
          'exec',
          '-m',
          'model-test',
          '-c',
          'model_reasoning_effort=high',
          'do work',
        ],
        tracked: {
          runId: 'imprun_1',
          parentExecutionId: 'agex_0',
          issueId: 'iss_1',
        },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(false)
    expect(projects.createExecution).toHaveBeenCalledOnce()
    expect(spawn).not.toHaveBeenCalled()
  })

  it('reports API field diagnostics when child creation fails', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    )
    const projects = stubProjects()
    vi.mocked(projects.createExecution).mockResolvedValue({
      data: null,
      error:
        'The request could not be processed. | code: projects/invalid-request | param: taskId | Unknown field taskId',
    })
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec', 'work'],
        tracked: {
          runId: 'imprun_1',
          parentExecutionId: 'agex_0',
          issueId: 'iss_1',
        },
      },
      { projects, probeVersion: async () => null }
    )
    expect(outcome.error).toContain('code: projects/invalid-request')
    expect(outcome.error).toContain('param: taskId')
    expect(outcome.error).toContain('Unknown field taskId')
  })

  it('marks the execution failed when the command exits nonzero', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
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

  it.each([null, 'partial'] as const)(
    'does not mark a worker completed with report %s',
    async (result) => {
      const { homeDir, binDir, env } = await fixtureHome()
      await installBinary(binDir, 'codex')
      await mkdir(join(homeDir, '.codex'), { recursive: true })
      await writeFile(
        join(homeDir, '.codex', 'config.toml'),
        '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
      )
      const projects = stubProjects()
      vi.mocked(projects.finalReport).mockResolvedValue({
        data: result ? { result } : null,
        error: null,
      })
      const outcome = await launchAgent(
        env,
        {
          harnessId: 'codex',
          command: ['codex', 'exec'],
          tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
        },
        {
          projects,
          spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
        }
      )
      expect(outcome.ok).toBe(false)
      expect(projects.calls).not.toContain('updateExecution:completed')
      if (!result) expect(projects.calls).toContain('updateExecution:failed')
    }
  )

  it('forwards worker credentials to the Codex MCP server', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    )
    const projects = stubProjects()
    const spawn = vi.fn<SpawnFn>(async () => ({
      exitCode: 0,
      signal: null,
      timedOut: false,
    }))
    await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec', 'work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn }
    )
    const [command, options] = spawn.mock.calls[0]!
    expect(command.slice(0, 3)).toEqual([
      'codex',
      '-c',
      expect.stringMatching(/^mcp_servers\.876-projects\.env_vars=\[/),
    ])
    const forwarded = JSON.parse(command[2]!.split('=')[1]!) as string[]
    expect(forwarded).toEqual(
      expect.arrayContaining([
        'PROJECTS_DELEGATION_TOKEN',
        'PROJECTS_EXECUTION_ID',
        'INIT_CWD',
      ])
    )
    for (const name of forwarded) expect(options.env[name]).toBeDefined()
    expect(command.slice(3)).toEqual(['exec', expect.any(String)])
  })

  it('leaves non-Codex commands unchanged', () => {
    expect(forwardCodexMcpEnv(['claude', '-p', 'x'], ['A'])).toEqual([
      'claude',
      '-p',
      'x',
    ])
    expect(forwardCodexMcpEnv(['codex', 'exec'], [])).toEqual(['codex', 'exec'])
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
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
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
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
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

  it('reconciles and revokes the token when observer preparation throws', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    const projects = stubProjects()
    projects.registerObserver = vi.fn(async () => {
      throw new Error('observer unavailable')
    })
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['claude', 'work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(false)
    expect(outcome.error).toContain('observer unavailable')
    expect(projects.calls).toContain('updateExecution:failed')
    expect(projects.calls).toContain('revokeDelegationToken')
    expect(spawn).not.toHaveBeenCalled()
  })

  it('revokes both credentials if telemetry setup throws after minting', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    const projects = stubProjects()
    projects.runtimeOtlpEndpoint = () => {
      throw new Error('endpoint unavailable')
    }
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['claude', 'work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn: vi.fn() }
    )
    expect(outcome.ok).toBe(false)
    expect(projects.calls).toContain('updateExecution:failed')
    expect(projects.calls).toContain('revokeDelegationToken')
    expect(projects.calls).toContain('revokeObserverCredential')
  })

  it('surfaces reconcile failures as warnings without hiding them', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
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

  it('ensures MCP by default for tracked launches', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    const projects = stubProjects()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'agy',
        command: ['agy', 'do work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn: async () => ({ exitCode: 0, signal: null, timedOut: false }),
      }
    )
    expect(outcome.ok).toBe(true)
    expect(outcome.preflight.ensured).toBe(true)
    expect(projects.calls).toContain('createExecution')
  })

  it('lets --no-ensure opt tracked launches out of MCP reconcile', async () => {
    const { binDir, env } = await fixtureHome()
    await installBinary(binDir, 'agy')
    const projects = stubProjects()
    const spawn = vi.fn()
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'agy',
        command: ['agy', 'do work'],
        ensure: false,
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      { projects, spawn }
    )
    expect(outcome.ok).toBe(false)
    expect(outcome.error).toContain('not registered')
    expect(projects.calls).toEqual([])
    expect(spawn).not.toHaveBeenCalled()
  })

  it('injects OTLP env for harnesses that honor it', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const projects = stubProjects()
    let seenEnv: Record<string, string> = {}
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: [
          'claude',
          '--session-id',
          '7da53926-3cf4-4f21-b19f-dfb1248c697d',
          'do work',
        ],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn: vi.fn(async (_command, options) => {
          seenEnv = options.env
          return { exitCode: 0, signal: null, timedOut: false }
        }),
      }
    )
    expect(outcome.ok).toBe(true)
    expect(seenEnv.OTEL_EXPORTER_OTLP_LOGS_ENDPOINT).toBe(
      'http://localhost:4030/v1/organizations/org_1/runtime/otlp'
    )
    expect(seenEnv.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT).toBe(
      'http://localhost:4030/v1/organizations/org_1/runtime/otlp'
    )
    expect(seenEnv.OTEL_EXPORTER_OTLP_HEADERS).toBe(
      'authorization=Bearer pjrt_child'
    )
    expect(projects.registerObserver).toHaveBeenCalledWith(
      expect.objectContaining({
        externalSessionId: '7da53926-3cf4-4f21-b19f-dfb1248c697d',
        harnessKey: 'claude-code',
      })
    )
  })

  it.each([
    ['codex', ['codex', 'exec', 'work']],
    ['claude', ['claude', '--continue']],
  ] as const)(
    'does not mint a credential for an unknown %s native session',
    async (harnessId, command) => {
      const { binDir, env } = await fixtureHome()
      await installBinary(binDir, harnessId)
      const projects = stubProjects()
      const outcome = await launchAgent(
        env,
        {
          harnessId,
          command: [...command],
          tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
        },
        {
          projects,
          spawn: vi.fn(async () => ({
            exitCode: 0,
            signal: null,
            timedOut: false,
          })),
        }
      )
      expect(outcome.ok).toBe(true)
      expect(outcome.warnings.join(' ')).toContain('native session identity')
      expect(projects.registerObserver).not.toHaveBeenCalled()
      expect(projects.mintObserverCredential).not.toHaveBeenCalled()
    }
  )

  it('warns and continues when observer registration fails', async () => {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'claude')
    await writeFile(
      join(homeDir, '.claude.json'),
      JSON.stringify({ mcpServers: { '876-projects': canonicalEntry(false) } })
    )
    const projects = stubProjects()
    projects.registerObserver = vi.fn(async () => {
      projects.calls.push('registerObserver')
      return { data: null, error: 'projects unreachable' }
    })
    let seenEnv: Record<string, string> = {}
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'claude',
        command: ['claude', 'do work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn: vi.fn(async (_command, options) => {
          seenEnv = options.env
          return { exitCode: 0, signal: null, timedOut: false }
        }),
      }
    )
    expect(outcome.ok).toBe(true)
    expect(outcome.warnings.join('\n')).toContain('telemetry unavailable')
    expect(seenEnv.PROJECTS_DELEGATION_TOKEN).toBe('pjdt_fresh')
    expect(seenEnv.PROJECTS_OBSERVER_CREDENTIAL).toBeUndefined()
    expect(projects.calls).not.toContain('revokeObserverCredential')
  })
})

describe('launchAgent supervised classification', () => {
  async function supervise(options: {
    spawnResult: Awaited<ReturnType<SpawnFn>>
    report: { result: string } | null
    startupTimedOut?: boolean
  }) {
    const { homeDir, binDir, env } = await fixtureHome()
    await installBinary(binDir, 'codex')
    await mkdir(join(homeDir, '.codex'), { recursive: true })
    await writeFile(
      join(homeDir, '.codex', 'config.toml'),
      '[mcp_servers."876-projects"]\ncommand = "pnpm"\nargs = ["--filter", "@876/projects-mcp", "--silent", "mcp"]\n'
    )
    const projects = stubProjects()
    projects.finalReport = vi.fn(async () => ({
      data: options.report,
      error: null,
    })) as unknown as LaunchProjectsClient['finalReport']
    const spawn: SpawnFn = vi.fn(async () => options.spawnResult)
    const outcome = await launchAgent(
      env,
      {
        harnessId: 'codex',
        command: ['codex', 'exec', 'do work'],
        tracked: { runId: 'imprun_1', parentExecutionId: 'agex_0' },
      },
      {
        projects,
        spawn,
        supervised: { startupTimedOut: () => options.startupTimedOut ?? false },
      }
    )
    const update = vi
      .mocked(projects.updateExecution)
      .mock.calls.map((call) => call[1])
      .find((input) => (input as { finishedAt?: number }).finishedAt)
    return { outcome, update, spawn }
  }

  it('captures output and records a usage limit from plain codex exec stderr', async () => {
    const { update, spawn } = await supervise({
      spawnResult: {
        exitCode: 1,
        signal: null,
        timedOut: false,
        outputTail:
          "ERROR: You've hit your usage limit. Try again at 9:41 PM.\n",
      },
      report: null,
    })
    expect(spawn).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({ captureOutput: true })
    )
    expect(update).toMatchObject({
      status: 'failed',
      outcome: 'failed',
      terminationReason: expect.stringMatching(/^usage-limit: /),
    })
  })

  it('records startup-timeout', async () => {
    const { update } = await supervise({
      spawnResult: { exitCode: null, signal: 'SIGTERM', timedOut: false },
      report: null,
      startupTimedOut: true,
    })
    expect(update).toMatchObject({
      status: 'failed',
      outcome: 'failed',
      terminationReason: expect.stringMatching(/^startup-timeout/),
    })
  })

  it('does not stamp a clean exit without a report as failed', async () => {
    const { update } = await supervise({
      spawnResult: {
        exitCode: 0,
        signal: null,
        timedOut: false,
        outputTail: '',
      },
      report: null,
    })
    expect(update).toMatchObject({
      status: 'completed',
      outcome: 'completed',
      terminationReason: expect.stringMatching(/^exited-without-report/),
    })
  })

  it('maps a stop signal to a canceled Execution', async () => {
    const { update } = await supervise({
      spawnResult: { exitCode: null, signal: 'SIGTERM', timedOut: false },
      report: null,
    })
    expect(update).toMatchObject({ status: 'canceled', outcome: 'cancelled' })
  })

  it('treats a final completed report as completed whatever the exit code', async () => {
    const { update } = await supervise({
      spawnResult: { exitCode: 1, signal: null, timedOut: false },
      report: { result: 'completed' },
    })
    expect(update).toMatchObject({ status: 'completed', outcome: 'completed' })
  })

  it('maps a partial report to a completed Execution handed off', async () => {
    const { update } = await supervise({
      spawnResult: { exitCode: 0, signal: null, timedOut: false },
      report: { result: 'partial' },
    })
    // The worker owns a partial report's state; the launcher stays out.
    expect(update).toBeUndefined()
  })
})

describe('probeHarnessVersion', () => {
  it('probes the Cline CLI version', async () => {
    const { env } = await fixtureHome()
    vi.mocked(nodeSpawn).mockClear()
    await expect(probeHarnessVersion('cline', env)).resolves.toBeNull()
    expect(vi.mocked(nodeSpawn)).toHaveBeenCalledWith(
      'cline',
      ['--version'],
      expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] })
    )
  })

  it('returns null when the probe spawn is unusable', async () => {
    const { env } = await fixtureHome()
    await expect(probeHarnessVersion('claude', env)).resolves.toBeNull()
  })
})

describe('defaultSpawn', () => {
  it('closes stdin when requested for a headless child', async () => {
    const child = new ChildProcess()
    vi.mocked(nodeSpawn).mockReturnValue(child)
    const result = defaultSpawn(['codex', 'exec', 'task'], {
      env: {},
      ignoreStdin: true,
    })
    expect(nodeSpawn).toHaveBeenCalledWith(
      'codex',
      ['exec', 'task'],
      expect.objectContaining({ stdio: ['ignore', 'inherit', 'inherit'] })
    )
    child.emit('exit', 0, null)
    await result
  })
  it('clears timeout escalation and signal listeners after an exiting child', async () => {
    vi.useFakeTimers()
    const child = new ChildProcess()
    const kill = vi.spyOn(child, 'kill').mockReturnValue(true)
    vi.mocked(nodeSpawn).mockReturnValue(child)
    const sigintListeners = process.listenerCount('SIGINT')
    const result = defaultSpawn(['worker'], { env: {}, timeoutMs: 100 })
    await vi.advanceTimersByTimeAsync(100)
    expect(kill).toHaveBeenCalledWith('SIGTERM')
    child.emit('exit', 0, null)
    await expect(result).resolves.toEqual({
      exitCode: 0,
      signal: null,
      timedOut: true,
    })
    await vi.advanceTimersByTimeAsync(5000)
    expect(kill).toHaveBeenCalledTimes(1)
    expect(process.listenerCount('SIGINT')).toBe(sigintListeners)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('fires onSpawn with the child pid and survives a throwing listener', async () => {
    const child = new ChildProcess()
    Object.defineProperty(child, 'pid', { value: 4242 })
    vi.mocked(nodeSpawn).mockReturnValue(child)
    const seen: Array<number | null> = []
    const result = defaultSpawn(['worker'], {
      env: {},
      onSpawn: (pid) => {
        seen.push(pid)
      },
    })
    child.emit('exit', 0, null)
    await expect(result).resolves.toMatchObject({ exitCode: 0 })
    expect(seen).toEqual([4242])

    const throwingChild = new ChildProcess()
    Object.defineProperty(throwingChild, 'pid', { value: 99 })
    vi.mocked(nodeSpawn).mockReturnValue(throwingChild)
    const throwing = defaultSpawn(['worker'], {
      env: {},
      onSpawn: () => {
        throw new Error('listener blew up')
      },
    })
    throwingChild.emit('exit', 0, null)
    await expect(throwing).resolves.toMatchObject({ exitCode: 0 })
  })
})
