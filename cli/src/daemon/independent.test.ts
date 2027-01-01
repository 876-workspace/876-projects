import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AgentSession, ExecutionBoard } from '@876/projects'
import { childStatusOf, formatChildLines } from '@876/projects/agent-daemon'

import { runCli, type CliOutput } from '../cli.js'
import type { HostEnvironment } from '../env.js'
import { formatExecutionBoard } from './fleet-command.js'
import { delegationReader } from './independent.js'

const apiMock = vi.hoisted(() => ({ resolveDelegationApi: vi.fn() }))
const recipeMock = vi.hoisted(() => ({ buildLaunchRecipe: vi.fn() }))
const rexMock = vi.hoisted(() => ({ launchRexRecipe: vi.fn() }))

vi.mock('./delegations.js', async (orig) => ({
  ...(await orig<typeof import('./delegations.js')>()),
  resolveDelegationApi: apiMock.resolveDelegationApi,
}))
vi.mock('./launch-recipe.js', async (orig) => ({
  ...(await orig<typeof import('./launch-recipe.js')>()),
  buildLaunchRecipe: recipeMock.buildLaunchRecipe,
}))
vi.mock('./rex-recipe-launcher.js', async (orig) => ({
  ...(await orig<typeof import('./rex-recipe-launcher.js')>()),
  launchRexRecipe: rexMock.launchRexRecipe,
}))

const collector = (): CliOutput & { lines: string[] } => {
  const lines: string[] = []
  return { lines, log: (line) => lines.push(line), error: () => {} }
}

describe('eight76 delegate places the launch by its role', () => {
  let home: string
  let env: HostEnvironment
  let create: ReturnType<typeof vi.fn>
  let list: ReturnType<typeof vi.fn>

  const liveOrchestrator = (id: string) => ({
    id,
    title: `Orchestrator ${id}`,
    issueId: 'iss_1',
    issueKey: 'PROJ-1',
    state: 'active',
    identity: { role: 'orchestrator' },
    children: [],
  })

  beforeEach(async () => {
    vi.clearAllMocks()
    for (const name of [
      'PROJECTS_EXECUTION_ID',
      'PROJECTS_PARENT_EXECUTION_ID',
      'PROJECTS_DELEGATION_TOKEN',
      'CLAUDE_CODE_SESSION_ID',
      'CLAUDE_SESSION_ID',
      'CODEX_THREAD_ID',
      'CODEX_SESSION_ID',
      'OPENCODE_SESSION_ID',
      'GEMINI_SESSION_ID',
    ])
      vi.stubEnv(name, undefined)
    // The launching shell carries the caller's session, as the hook leaves it.
    vi.stubEnv('PROJECTS_PARENT_SESSION', 'agex_caller')
    home = await mkdtemp(join(tmpdir(), '876-independent-'))
    env = {
      homeDir: home,
      pathDirs: ['/usr/bin'],
      platform: 'linux',
      pathSeparator: ':',
    }
    create = vi.fn().mockResolvedValue({
      data: { executionId: 'agex_new' },
      error: null,
    })
    list = vi.fn().mockResolvedValue({ data: { sessions: [] }, error: null })
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org_test',
      projects: {
        agentSessions: {
          list,
          retrieveStatus: vi.fn(async (_org: string, id: string) => ({
            data: { id, state: 'active' },
            error: null,
          })),
        },
        delivery: {
          delegations: { create },
          delegation: { runtimeUpdate: vi.fn(), verify: vi.fn() },
        },
        preferences: {
          list: vi.fn().mockResolvedValue({
            data: { preferences: [], unknownKeys: [] },
            error: null,
          }),
        },
      },
    })
    recipeMock.buildLaunchRecipe.mockResolvedValue({
      executionId: 'agex_new',
      label: 'agex_new',
      machine: 'fixture',
      runtime: 'rex',
      cwd: home,
      command: ['codex', 'exec'],
      envFile: join(home, 'env.json'),
      after: [],
      route: { harness: 'codex', model: 'gpt-5' },
      warnings: [],
      checks: [],
      advice: { usage: [] },
    })
    rexMock.launchRexRecipe.mockResolvedValue({
      blockRef: 'block:1',
      pid: 1,
      machineId: 'm1',
      bindingRecorded: true,
    })
  })

  afterEach(async () => {
    vi.unstubAllEnvs()
    await rm(home, { recursive: true, force: true })
  })

  const delegate = async (...args: string[]) => {
    const out = collector()
    const code = await runCli(
      ['delegate', '--issue', 'PROJ-1', ...args, '--cwd', home, '--json'],
      env,
      out
    )
    return { code, out, result: JSON.parse(out.lines.at(-1)!) }
  }

  it('starts an orchestrator at the top level and records its caller', async () => {
    const { code, result } = await delegate(
      '--task',
      'Run it',
      '--type',
      'orchestrator'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      independent: true,
      parentExecutionId: 'agex_caller',
      role: 'orchestrator',
    })
    expect(result.launchedBy).toEqual({ id: 'agex_caller' })
  })

  it.each([
    ['orchestrator', true],
    ['implementer', false],
    ['reviewer', false],
    ['verifier', false],
    ['researcher', false],
    ['planner', false],
    ['documenter', false],
    ['writer', false],
  ] as const)('launches a %s by its definition', async (type, independent) => {
    const { code } = await delegate('--task', 'Run it', '--type', type)

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      role: type,
      parentExecutionId: 'agex_caller',
      ...(independent ? { independent: true } : {}),
    })
    if (!independent)
      expect(create.mock.calls[0]![1]).not.toHaveProperty('independent')
  })

  it('refuses an unknown type with the list of types', async () => {
    const { code, result } = await delegate(
      '--task',
      'Run it',
      '--type',
      'tester'
    )

    expect(code).not.toBe(0)
    expect(result.error).toContain(
      'Unknown agent type "tester". Types: orchestrator,'
    )
    expect(create).not.toHaveBeenCalled()
  })

  it('starts an orchestrator with no caller at the top level', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', undefined)

    const { code, result } = await delegate(
      '--task',
      'Run it',
      '--type',
      'orchestrator'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({ independent: true })
    expect(create.mock.calls[0]![1]).not.toHaveProperty('parentExecutionId')
    expect(result.launchedBy).toBeUndefined()
  })

  it.each([
    [
      'an orchestrator with --parent',
      ['--type', 'orchestrator', '--parent', 'agex_p'],
      'agex_p',
    ],
    ['a worker with --parent', ['--parent', 'agex_p'], 'agex_p'],
    ['a worker with a known caller', [], 'agex_caller'],
  ])('runs %s under that session', async (_name, args, parent) => {
    const { code } = await delegate('--task', 'Run it', ...args)

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: parent,
    })
    expect(create.mock.calls[0]![1]).not.toHaveProperty('independent')
    expect(list).not.toHaveBeenCalled()
  })

  it('runs a worker with no caller under the one live orchestrator on its Issue', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', undefined)
    list.mockResolvedValue({
      data: {
        sessions: [
          {
            ...liveOrchestrator('agex_root'),
            identity: { role: 'implementer' },
            children: [
              liveOrchestrator('agex_orch'),
              { ...liveOrchestrator('agex_ended'), state: 'ended' },
              {
                ...liveOrchestrator('agex_other'),
                issueId: 'iss_2',
                issueKey: 'PROJ-2',
              },
            ],
          },
        ],
      },
      error: null,
    })

    const { code, result } = await delegate('--task', 'Run it')

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'agex_orch',
    })
    expect(result.warnings).toContain(
      'No calling session was found; this launch runs under agex_orch, the live orchestrator on its Issue.'
    )
  })

  it.each([
    [[], 'no live orchestrator works on this Issue'],
    [
      [liveOrchestrator('agex_a'), liveOrchestrator('agex_b')],
      'several live orchestrators work on this Issue: agex_a (Orchestrator agex_a), agex_b (Orchestrator agex_b)',
    ],
  ])(
    'refuses a worker with no caller when the Issue has %#',
    async (sessions, message) => {
      vi.stubEnv('PROJECTS_PARENT_SESSION', undefined)
      list.mockResolvedValue({ data: { sessions }, error: null })

      const { code, out } = await delegate('--task', 'Run it')

      expect(code).toBe(1)
      expect(out.lines.join('\n')).toContain(message)
      expect(out.lines.join('\n')).toContain(
        'with --machine <name of this machine>.'
      )
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('sends --task with --brief as the instructions of this launch', async () => {
    const { code } = await delegate(
      '--brief',
      'impbrf_1',
      '--task',
      'Merge main first.'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      briefId: 'impbrf_1',
      continuationNote: 'Merge main first.',
    })
    expect(create.mock.calls[0]![1]).not.toHaveProperty('task')
  })

  it('refuses --independent by name', async () => {
    const out = collector()

    expect(
      await runCli(['delegate', '--brief', 'b', '--independent'], env, out)
    ).toBe(2)
    expect(out.lines.join('\n')).toContain(
      'Unknown option for delegate: --independent.'
    )
  })
})

describe('independent orchestrators in the lists', () => {
  it('shows one as a root with its launcher, beside a nested one', () => {
    const orchestrator = (over: Record<string, unknown>) => ({
      runId: 'r',
      issueId: 'i',
      issueIdentifier: 'PROJ-1',
      harness: null,
      title: null,
      runningWorkers: 0,
      ageSeconds: 1,
      ...over,
    })
    const text = formatExecutionBoard({
      machines: [
        {
          machineId: 'm1',
          label: 'm1',
          online: true,
          requests: [],
          orchestrators: [
            orchestrator({ executionId: 'agex_launcher' }),
            orchestrator({
              executionId: 'agex_nested',
              parentExecutionId: 'agex_launcher',
            }),
            orchestrator({
              executionId: 'agex_own',
              launchedByExecutionId: 'agex_launcher',
            }),
          ],
        },
      ],
      claims: [
        {
          issueIdentifier: 'PROJ-1',
          executionId: 'agex_own',
          launchedByExecutionId: 'agex_launcher',
          ownerUserId: null,
          ownerName: 'Ada',
          state: 'running',
          ageSeconds: 7200,
          claimedAt: 1,
          expiresAt: null,
        },
      ],
    } as unknown as ExecutionBoard)
    const line = (id: string) =>
      text
        .split('\n')
        .find((entry) => entry.includes(`orchestrator PROJ-1     ${id} `))!

    expect(line('agex_own')).toMatch(
      /^ {2}orchestrator.*Launched by agex_launcher$/
    )
    expect(line('agex_nested')).toMatch(
      /^ {4}orchestrator.*parent agex_launcher$/
    )
    expect(text).toContain(
      'claim PROJ-1     agex_own  running 2h  Ada  Launched by agex_launcher'
    )
  })

  it('marks a nested orchestrator among the children', () => {
    const child = (role: string) =>
      childStatusOf({
        id: `agex_${role}`,
        identity: {
          role,
          harness: { value: null },
          model: { value: null },
        },
        startedAt: '2026-12-23T00:00:00Z',
        state: 'active',
        endReason: null,
      } as unknown as AgentSession)

    expect(formatChildLines(child('orchestrator'), 0)[0]).toMatch(
      /^agex_orchestrator {2}orchestrator {2}active/
    )
    expect(formatChildLines(child('implementer'), 0)[0]).toMatch(
      /^agex_implementer {2}active/
    )
  })

  it("reads a delegation's record through its parent, launcher or itself", () => {
    expect(delegationReader({ parentExecutionId: 'p' }, 'x')).toBe('p')
    expect(
      delegationReader(
        { parentExecutionId: null, launchedByExecutionId: 'l' },
        'x'
      )
    ).toBe('l')
    expect(
      delegationReader(
        { parentExecutionId: null, sourceRef: 'delegation:independent:x' },
        'x'
      )
    ).toBe('x')
    expect(delegationReader({ parentExecutionId: null }, 'x')).toBeNull()
  })
})
