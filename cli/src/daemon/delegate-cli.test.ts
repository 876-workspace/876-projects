import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'

const daemonMock = vi.hoisted(() => ({
  createDaemonClient: vi.fn(),
  daemonPaths: vi.fn(),
  ensureDaemon: vi.fn(),
}))

const apiMock = vi.hoisted(() => ({
  resolveDelegationApi: vi.fn(),
}))

vi.mock('@876/projects/agent-daemon', () => ({
  createDaemonClient: daemonMock.createDaemonClient,
  daemonPaths: daemonMock.daemonPaths,
  ensureDaemon: daemonMock.ensureDaemon,
}))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))

function collector(): CliOutput & { lines: string[] } {
  const lines: string[] = []
  return {
    lines,
    log: (message: string) => lines.push(message),
  }
}

describe('eight76 delegate CLI', () => {
  let tempHome: string
  let env: HostEnvironment
  let fakeClient: { call: ReturnType<typeof vi.fn> }
  let fakeApi: {
    organizationId: string
    projects: {
      delivery: {
        delegations: {
          create: ReturnType<typeof vi.fn>
        }
        briefs: {
          retrieve: ReturnType<typeof vi.fn>
        }
      }
    }
  }

  beforeEach(async () => {
    vi.clearAllMocks()
    tempHome = await mkdtemp(join(tmpdir(), '876-delegate-cli-'))
    env = {
      homeDir: tempHome,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
    daemonMock.daemonPaths.mockReturnValue({
      socket: join(tempHome, 'daemon.sock'),
      dir: tempHome,
    })

    fakeClient = {
      call: vi.fn(),
    }
    daemonMock.ensureDaemon.mockResolvedValue(fakeClient)

    fakeApi = {
      organizationId: 'org_test',
      projects: {
        delivery: {
          delegations: {
            create: vi.fn(),
          },
          briefs: {
            retrieve: vi.fn(),
          },
        },
      },
    }
    apiMock.resolveDelegationApi.mockResolvedValue(fakeApi as never)
  })

  afterEach(async () => {
    delete process.env.PROJECTS_EXECUTION_ID
    await rm(tempHome, { recursive: true, force: true })
  })

  it('prints usage and returns 2 when neither task nor brief is passed', async () => {
    const out = collector()
    const code = await runCli(['delegate'], env, out)
    expect(code).toBe(2)
    expect(out.lines.join('\n')).toContain(
      'Usage: eight76 delegate --task <text>|--brief <id>'
    )
  })

  it('launches through the daemon and prints launched summary', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_cli',
        executionId: 'agex_child_cli',
        briefId: 'brief_cli_1',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: {
        id: 'brief_cli_1',
        key: 'PRJ-B100',
        title: 'CLI brief',
      },
      error: null,
    })

    fakeClient.call.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 5678 }
      if (method === 'delegation.start') {
        return {
          ok: true,
          executionId: 'agex_child_cli',
          profile: 'claude',
          state: 'running',
          warnings: [],
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Run CLI delegation test',
        '--role',
        'implementer',
        '--profile',
        'claude',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    const output = out.lines.join('\n')
    expect(output).toContain(
      'Started claude (claude, default) on Brief PRJ-B100 as task agex_child_cli.'
    )
    expect(output).toContain('You will get a notice when it finishes')
    expect(fakeClient.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'agex_child_cli',
      })
    )
  })

  it('prints daemon unreachable summary with native command when daemon cannot be reached', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_down',
        executionId: 'agex_child_down',
        briefId: 'brief_down',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: {
        id: 'brief_down',
        key: 'PRJ-B101',
        title: 'Down brief',
        objective: 'Ship the down fix',
        scopePaths: ['src/**'],
        forbiddenPaths: [],
      },
      error: null,
    })

    daemonMock.ensureDaemon.mockResolvedValue(null)

    const out = collector()
    const code = await runCli(
      [
        'delegate',
        '--task',
        'Run unreachable test',
        '--harness',
        'codex',
        '--model',
        'gpt-5',
      ],
      env,
      out
    )

    expect(code).toBe(0)
    const output = out.lines.join('\n')
    expect(output).toContain(
      '876 could not reach its local agent daemon, so no worker was started.'
    )
    expect(output).toContain('Brief PRJ-B101')
    expect(output).toContain('child task agex_child_down')
    expect(output).toContain('PROJECTS_BRIEF_ID=brief_down')
    expect(output).toContain('PROJECTS_PARENT_SESSION=agex_parent_root')
    expect(output).toMatch(/ codex exec .*--model gpt-5/)
    expect(output).toContain('projects_context')
    expect(output).toContain('Ship the down fix')
  })

  it('reports no launch profile instead of an unrunnable command when none can be determined', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'
    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_none',
        executionId: 'agex_child_none',
        briefId: 'brief_none',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })
    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_none', key: 'PRJ-B103', title: 'None' },
      error: null,
    })
    daemonMock.ensureDaemon.mockResolvedValue(null)

    const out = collector()
    const code = await runCli(['delegate', '--task', 'No profile'], env, out)
    expect(code).toBe(1)
    expect(out.lines.join('\n')).toContain('No launch profile found')
  })

  it('maps preflight failure to projects/ code and exits 1', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_parent_root'

    fakeApi.projects.delivery.delegations.create.mockResolvedValueOnce({
      data: {
        taskId: 'agex_child_fail',
        executionId: 'agex_child_fail',
        briefId: 'brief_fail',
        runId: 'run_cli',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    })

    fakeApi.projects.delivery.briefs.retrieve.mockResolvedValueOnce({
      data: { id: 'brief_fail', key: 'PRJ-B102', title: 'Fail brief' },
      error: null,
    })

    fakeClient.call.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 5678 }
      if (method === 'delegation.start') {
        return {
          ok: false,
          executionId: 'agex_child_fail',
          code: 'workspace-not-installed',
          error:
            "/dir has a package.json but no node_modules. Run the project's install command there, or delegate again with install: true.",
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const out = collector()
    const code = await runCli(
      ['delegate', '--task', 'Preflight test'],
      env,
      out
    )

    expect(code).toBe(1)
    const output = out.lines.join('\n')
    expect(output).toContain('Error [projects/workspace-not-installed]')
    expect(output).toContain('has a package.json but no node_modules')
  })
})
