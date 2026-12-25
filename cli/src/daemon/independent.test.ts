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
import { commandReparent } from './reparent-command.js'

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

describe('eight76 delegate --independent', () => {
  let home: string
  let env: HostEnvironment
  let create: ReturnType<typeof vi.fn>
  let verify: ReturnType<typeof vi.fn>

  beforeEach(async () => {
    vi.clearAllMocks()
    for (const name of [
      'PROJECTS_EXECUTION_ID',
      'PROJECTS_PARENT_EXECUTION_ID',
      'PROJECTS_DELEGATION_TOKEN',
      'CLAUDE_CODE_SESSION_ID',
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
    verify = vi.fn()
    apiMock.resolveDelegationApi.mockResolvedValue({
      organizationId: 'org_test',
      projects: {
        delivery: {
          delegations: { create },
          delegation: { runtimeUpdate: vi.fn(), verify },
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
    const code = await runCli(['delegate', ...args, '--cwd', home], env, out)
    return { code, out, result: JSON.parse(out.lines.at(-1)!) }
  }

  it('records the calling session as the launcher, not the parent', async () => {
    const { code, result } = await delegate(
      '--issue',
      'PROJ-1',
      '--task',
      'Run it',
      '--independent'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      independent: true,
      parentExecutionId: 'agex_caller',
      role: 'orchestrator',
    })
    expect(result.launchedBy).toEqual({ id: 'agex_caller' })
    expect(result.warnings).toEqual([])
    expect(verify).not.toHaveBeenCalled()
  })

  it('launches when no session is calling', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', undefined)

    const { code, result } = await delegate(
      '--brief',
      'impbrf_1',
      '--independent'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).not.toHaveProperty('parentExecutionId')
    expect(result.launchedBy).toBeUndefined()
  })

  it('keeps an orchestrator nested without the option and says so', async () => {
    const { code, result } = await delegate(
      '--brief',
      'impbrf_1',
      '--role',
      'orchestrator'
    )

    expect(code).toBe(0)
    expect(create.mock.calls[0]![1]).not.toHaveProperty('independent')
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'agex_caller',
    })
    expect(result.warnings).toEqual([
      expect.stringContaining('nested under agex_caller. Pass --independent'),
    ])
  })

  it.each([
    [
      ['--brief', 'b', '--parent', 'agex_p'],
      'cannot be combined with --parent',
    ],
    [['--brief', 'b', '--role', 'reviewer'], 'launches an orchestrator'],
    [['--task', 't'], 'needs --brief <id> or --issue <key>'],
  ])('refuses %j', async (args, message) => {
    const out = collector()

    expect(await runCli(['delegate', ...args, '--independent'], env, out)).toBe(
      2
    )
    expect(out.lines.join('\n')).toContain(message)
    expect(create).not.toHaveBeenCalled()
  })
})

describe('eight76 reparent --independent', () => {
  const env = { homeDir: '/home/dev' } as HostEnvironment
  const setup = (error: { message: string } | null = null) => {
    const update = vi.fn(async () => ({ data: error ? null : {}, error }))
    const calling = vi.fn(async () => 'agex_caller')
    const out = collector()
    const run = (...args: string[]) =>
      commandReparent(env, out, args, {
        api: {
          organizationId: 'org_1',
          projects: { agentSessions: { update } },
        } as never,
        callingExecutionId: calling,
      })
    return { update, calling, out, run }
  }

  it('moves the session to the top level without a calling session', async () => {
    const { update, calling, out, run } = setup()

    expect(await run('agex_o', '--independent')).toBe(0)
    expect(update).toHaveBeenCalledWith('org_1', 'agex_o', { parentId: null })
    expect(calling).not.toHaveBeenCalled()
    expect(out.lines).toEqual(['agex_o now runs at the top level.'])
  })

  it('refuses --parent with --independent', async () => {
    const { update, run } = setup()

    expect(await run('agex_o', '--independent', '--parent', 'agex_p')).toBe(2)
    expect(update).not.toHaveBeenCalled()
  })

  it("reports the API's refusal of a session that is not the caller's", async () => {
    const { out, run } = setup({ message: 'not allowed' })

    expect(await run('agex_o', '--independent')).toBe(1)
    expect(out.lines).toEqual(['Error: not allowed'])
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
      'claim PROJ-1     agex_own  Ada  Launched by agex_launcher'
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
