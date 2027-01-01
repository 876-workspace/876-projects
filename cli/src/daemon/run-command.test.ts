import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import type { DelegationApi } from './delegations.js'
import { writeAccountsConfig } from './accounts.js'
import {
  buildInteractiveHarnessCommand,
  buildTmuxSessionArgs,
  commandRun,
  parseRunArgs,
  type RunDeps,
  type TmuxLaunchInput,
  callingIdentity,
} from './run-command.js'

const cwd = '/work'

const INSTALLS: Record<
  string,
  {
    harness: string
    model: string
    effort?: string
    env?: Record<string, string>
  }
> = {
  claude2: {
    harness: 'claude',
    model: 'sonnet',
    env: { CLAUDE_CONFIG_DIR: '/home/dev/.claude-2' },
  },
  codex1: {
    harness: 'codex',
    model: 'gpt-5',
    effort: 'high',
    env: { CODEX_HOME: '/home/dev/.codex-1' },
  },
  opencode1: { harness: 'opencode', model: 'claude-sonnet' },
  agy1: { harness: 'agy', model: 'gemini-3' },
}
/** The launch flags that name an install and the model it runs. */
const acct = (id: keyof typeof INSTALLS & string): string[] => [
  '--account',
  id,
  '--model',
  INSTALLS[id]!.model,
]
const accountsFor = () => ({
  accounts: {},
  instances: Object.fromEntries(
    Object.entries(INSTALLS).map(([id, install]) => [
      id,
      {
        id,
        harness: install.harness,
        accountKey: id,
        ...(install.env ? { env: install.env } : {}),
      },
    ])
  ),
})

let env: HostEnvironment
let homeDir: string
beforeEach(async () => {
  vi.stubEnv('PROJECTS_DELEGATION_TOKEN', undefined)
  homeDir = await mkdtemp(join(tmpdir(), '876-run-command-'))
  await writeAccountsConfig(homeDir, accountsFor())
  env = { homeDir } as unknown as HostEnvironment
})
afterEach(() => {
  vi.unstubAllEnvs()
})

function setup(
  options: {
    started?: unknown
    created?: unknown
    parent?: string | undefined
    client?: RunDeps['client']
    startTmux?: RunDeps['startTmux']
    killTmux?: RunDeps['killTmux']
    token?: string | null
    brief?: Record<string, unknown> | null
    preferences?: { key: string; value: unknown }[]
    /** The session the start check reads; without it the check is skipped. */
    session?: Record<string, unknown>
  } = {}
) {
  const lines: string[] = []
  const preferencesList = vi.fn().mockResolvedValue({
    data: { preferences: options.preferences ?? [], unknownKeys: [] },
    error: null,
  })
  const create = vi.fn().mockResolvedValue(
    options.created ?? {
      data: { executionId: 'exe_child', runId: 'run_1' },
      error: null,
    }
  )
  const runtimeUpdate = vi
    .fn()
    .mockResolvedValue({ data: { updated: true }, error: null })
  const verify = vi.fn()
  const briefRetrieve = vi.fn().mockResolvedValue({
    data: options.brief ?? null,
    error: null,
  })
  const issueDelegationToken = vi.fn().mockResolvedValue({
    data:
      options.token === null
        ? null
        : {
            id: 'dtok_1',
            token: options.token ?? 'pjdt_secret_token',
            expiresAt: 9999999999,
          },
    error: options.token === null ? 'token denied' : null,
  })
  const call = vi.fn().mockImplementation(async (method: string) => {
    if (method === 'watch.register') return { watching: true }
    return (
      options.started ?? {
        ok: true,
        executionId: 'exe_child',
        route: 'claude2',
        state: 'running',
        warnings: [],
      }
    )
  })
  const tmuxCalls: TmuxLaunchInput[] = []
  const startTmux =
    options.startTmux ??
    vi.fn(async (input: TmuxLaunchInput) => {
      tmuxCalls.push(input)
      return { pid: 4321, startTime: '987654' }
    })
  const killTmux = options.killTmux ?? vi.fn(async () => {})
  const deps: RunDeps = {
    cwd,
    api: {
      baseUrl: 'https://projects.example.test',
      organizationId: 'org_1',
      projects: {
        delivery: {
          delegations: { create },
          delegation: { runtimeUpdate, verify },
          briefs: { retrieve: briefRetrieve },
        },
        preferences: { list: preferencesList },
        ...(options.session
          ? {
              agentSessions: {
                retrieve: async () => ({ data: options.session, error: null }),
              },
            }
          : {}),
      },
      launch: { issueDelegationToken },
    } as unknown as DelegationApi,
    parentExecutionId: async () =>
      'parent' in options ? options.parent : 'exe_parent',
    client: options.client ?? (async () => ({ call })),
    startTmux,
    killTmux,
    machineId: async () => 'machine_test',
    sessionId: () => '11111111-1111-4111-8111-111111111111',
  }
  return {
    verify,
    lines,
    create,
    runtimeUpdate,
    briefRetrieve,
    issueDelegationToken,
    call,
    tmuxCalls,
    startTmux,
    killTmux,
    run: (...argv: string[]) =>
      commandRun(env, { log: (line) => lines.push(line) }, argv, deps),
  }
}

describe('parseRunArgs', () => {
  it('takes an account, name, cwd, brief, report and the prompt after --', () => {
    expect(
      parseRunArgs(
        [
          '--account',
          'claude2',
          '--name',
          'p3',
          '--cwd',
          'repo',
          '--report',
          'out/report.md',
          '--max-runtime',
          '600000',
          '--',
          'Do',
          'the',
          'work',
        ],
        cwd
      )
    ).toEqual({
      account: 'claude2',
      name: 'p3',
      cwd: '/work/repo',
      report: 'out/report.md',
      maxRuntimeMs: 600000,
      attach: false,
      json: false,
      confirmTimeoutMs: 30_000,
      prompt: 'Do the work',
    })
  })

  it('takes --attach without requiring a prompt or brief, and keeps post--- flags in prompt', () => {
    expect(
      parseRunArgs(['--attach', '--account', 'claude2', '--name', 'pair'], cwd)
    ).toEqual({
      account: 'claude2',
      name: 'pair',
      cwd: '/work',
      attach: true,
      json: false,
      confirmTimeoutMs: 30_000,
      prompt: '',
    })
    expect(
      parseRunArgs(['--name', 'p3', '--', '--attach', '--json'], cwd)
    ).toMatchObject({
      attach: false,
      json: false,
      prompt: '--attach --json',
    })
  })

  it('takes a harness and model', () => {
    expect(
      parseRunArgs(
        [
          '--harness',
          'codex',
          '--model',
          'gpt-5',
          '--name',
          'n',
          '--brief',
          'brf_1',
          '--issue',
          'PROJ-246',
          '--allow-open-decisions',
        ],
        cwd
      )
    ).toMatchObject({
      issue: 'PROJ-246',
      harness: 'codex',
      model: 'gpt-5',
      brief: 'brf_1',
      allowOpenDecisions: true,
    })
  })

  it.each([
    [['--', 'x'], '--name is required.'],
    [['--name', 'n'], 'Pass --brief <id> or the prompt after --.'],
    [['claude2', '--name', 'n', '--', 'x'], 'Unexpected argument claude2.'],
    [['--name', 'n', '--profile'], '--profile needs a value.'],
    [['--name', 'n', '--bogus', '--', 'x'], 'Unknown option --bogus.'],
    [['--name'], '--name needs a value.'],
    [
      ['--name', 'n', '--max-runtime', 'soon', '--', 'x'],
      '--max-runtime takes milliseconds.',
    ],
    [
      ['--harness', 'codex', '--model', '-p', '--name', 'n', '--', 'x'],
      'Invalid --model: model must be a single non-empty value and must not start with "-".',
    ],
  ])('rejects %j', (argv, error) => {
    expect(parseRunArgs(argv, cwd)).toEqual({ error })
  })
})

describe('commandRun', () => {
  afterEach(async () => {
    await rm(homeDir, { recursive: true, force: true })
    vi.unstubAllEnvs()
  })

  it('creates the child Execution and has the daemon start it with the report path', async () => {
    const { run, create, call, lines } = setup()
    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'p3',
        '--report',
        'r.md',
        '--',
        'Do it'
      )
    ).toBe(0)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        parentExecutionId: 'exe_parent',
        task: 'Do it',
        target: { account: 'claude2', model: 'sonnet' },
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(call).toHaveBeenCalledWith(
      'delegation.start',
      {
        executionId: 'exe_child',
        cwd: '/work',
        reportPath: 'r.md',
      },
      120_000
    )
    expect(lines).toEqual([
      'p3: started as exe_child on route claude2. You will get a notice when it ends and when its report is ready.',
      'tap: stream',
    ])
  })

  it('forwards the role and additional grants to the managed launch', async () => {
    const { run, create, call } = setup()

    const code = await run(
      ...acct('claude2'),
      '--name',
      'granted',
      '--type',
      'reviewer',
      '--grant',
      'issue.update, goal.manage',
      '--',
      'Update project records'
    )

    expect(code).toBe(0)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        role: 'reviewer',
        parentExecutionId: 'exe_parent',
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(call).toHaveBeenCalledWith(
      'delegation.start',
      {
        executionId: 'exe_child',
        cwd: '/work',
        grants: ['issue.update', 'goal.manage'],
      },
      120_000
    )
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
  ] as const)(
    'launches a %s by its definition: independent %s',
    async (type, independent) => {
      const { run, create } = setup()
      const code = await run(
        ...acct('claude2'),
        '--name',
        'typed',
        '--type',
        type,
        '--brief',
        'brf_1'
      )
      expect(code).toBe(0)
      expect(create).toHaveBeenCalledWith(
        'org_1',
        expect.objectContaining({
          role: type,
          ...(independent
            ? { independent: true }
            : { parentExecutionId: 'exe_parent' }),
        }),
        expect.anything()
      )
    }
  )

  it('refuses an unknown type with the list of types and creates nothing', async () => {
    const { run, create, lines } = setup()
    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'x',
        '--type',
        'tester',
        '--',
        'Do it'
      )
    ).toBe(2)
    expect(lines).toEqual([
      'Unknown agent type "tester". Types: orchestrator, implementer, reviewer, verifier, researcher, planner, documenter, writer.',
    ])
    expect(create).not.toHaveBeenCalled()
  })

  it('launches a custom type of the organization under its caller', async () => {
    const { run, create } = setup({
      preferences: [
        {
          key: 'delegation.agentTypes',
          value: {
            custom: [
              {
                key: 'security-reviewer',
                name: 'Security reviewer',
                base: 'reviewer',
              },
            ],
          },
        },
      ],
    })
    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'x',
        '--type',
        'security-reviewer',
        '--',
        'Check it'
      )
    ).toBe(0)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        role: 'security-reviewer',
        parentExecutionId: 'exe_parent',
      }),
      expect.anything()
    )
  })

  it('rejects a grant missing from the active launcher credential before creating a child', async () => {
    vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'pjdt_test')
    const { run, create, call, verify, lines } = setup()
    verify.mockResolvedValue({
      data: {
        executionId: 'exe_parent',
        scopeRole: 'worker',
        capabilities: ['execution.delegate'],
      },
      error: null,
    })

    const code = await run(
      ...acct('claude2'),
      '--name',
      'denied',
      '--grant',
      'issue.update',
      '--',
      'Update a record'
    )

    expect(code).toBe(1)
    expect(lines).toEqual([
      'The launcher credential does not authorize this delegation: it does not hold issue.update. Remove them from --grant, or launch from a session that holds them.',
    ])
    expect(create).not.toHaveBeenCalled()
    expect(call).not.toHaveBeenCalled()
  })

  it('sends --effort with --account and prints the route the daemon launched (PROJ-230)', async () => {
    const { run, create, lines } = setup({
      started: {
        ok: true,
        executionId: 'exe_child',
        route: 'codex1',
        harness: 'codex',
        model: 'gpt-5',
        effort: 'low',
        state: 'running',
        warnings: [],
      },
    })
    expect(
      await run(
        ...acct('codex1'),
        '--effort',
        'low',
        '--name',
        'p3',
        '--',
        'Do it'
      )
    ).toBe(0)
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        target: { account: 'codex1', model: 'gpt-5', effort: 'low' },
      }),
      expect.anything()
    )
    expect(lines[0]).toBe(
      'p3: started as exe_child on route codex1 (codex, gpt-5, low). You will get a notice when it ends.'
    )
  })

  it('prints preflight warnings returned by delegation.start', async () => {
    const { run, lines } = setup({
      started: {
        ok: true,
        executionId: 'exe_child',
        route: 'codex1',
        state: 'running',
        warnings: [
          'Warning: model "gpt-6.9" is not in the known models for codex; launching anyway.',
        ],
      },
    })
    expect(
      await run(
        '--harness',
        'codex',
        '--model',
        'gpt-6.9',
        '--name',
        'p3',
        '--',
        'Do it'
      )
    ).toBe(0)
    expect(lines[0]).toContain(
      'Warning: model "gpt-6.9" is not in the known models for codex; launching anyway.'
    )
  })

  it('prints tap: process for non-stream harnesses and includes tap in --json output', async () => {
    const { run, lines } = setup({
      started: {
        ok: true,
        executionId: 'exe_child',
        route: 'opencode1',
        state: 'running',
        warnings: [],
      },
    })
    expect(
      await run(...acct('opencode1'), '--name', 'oc', '--', 'Check files')
    ).toBe(0)
    expect(lines).toEqual([
      'oc: started as exe_child on route opencode1. You will get a notice when it ends.',
      'tap: process',
    ])

    const jsonRun = setup()
    expect(
      await jsonRun.run(
        ...acct('claude2'),
        '--name',
        'p3',
        '--json',
        '--',
        'Do it'
      )
    ).toBe(0)
    expect(JSON.parse(jsonRun.lines[0]!)).toEqual({
      ok: true,
      executionId: 'exe_child',
      state: 'running',
      tap: 'stream',
    })
  })

  it('binds an existing Brief instead of creating a task', async () => {
    const { run, create } = setup()
    await run(
      '--harness',
      'claude',
      '--model',
      'sonnet',
      '--name',
      'n',
      '--brief',
      'brf_1'
    )
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'exe_parent',
      briefId: 'brf_1',
      target: { harness: 'claude', model: 'sonnet' },
    })
  })

  it('never sends the --name slug as the title: file heading, then --title, else none', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'run-title-cmd-'))
    try {
      await writeFile(join(dir, 'brief.md'), '# Readable brief title\n\nBody')
      const first = setup()
      await first.run(
        '--harness',
        'claude',
        '--model',
        'sonnet',
        '--name',
        'proj132-p06',
        '--cwd',
        dir,
        '--',
        'Read brief.md'
      )
      expect(first.create.mock.calls[0]![1]).toMatchObject({
        title: 'Readable brief title',
      })
      const explicit = setup()
      await explicit.run(
        '--harness',
        'claude',
        '--model',
        'sonnet',
        '--name',
        'proj132-p06',
        '--title',
        'Chosen title',
        '--cwd',
        dir,
        '--',
        'Read brief.md'
      )
      expect(explicit.create.mock.calls[0]![1]).toMatchObject({
        title: 'Chosen title',
      })
      const none = setup()
      await none.run(
        '--harness',
        'claude',
        '--model',
        'sonnet',
        '--name',
        'proj132-p06',
        '--cwd',
        dir,
        '--',
        'fix the flaky test'
      )
      expect(none.create.mock.calls[0]![1]).not.toHaveProperty('title')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('forwards allowOpenDecisions: true when --allow-open-decisions is passed with --brief', async () => {
    const { run, create } = setup()
    expect(
      await run(
        '--harness',
        'claude',
        '--model',
        'sonnet',
        '--name',
        'n',
        '--brief',
        'brf_1',
        '--allow-open-decisions'
      )
    ).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'exe_parent',
      briefId: 'brf_1',
      allowOpenDecisions: true,
      target: { harness: 'claude', model: 'sonnet' },
    })
  })

  it('uses a local profile for a Brief and lets explicit launch flags win', async () => {
    await writeFile(
      join(homeDir, '.876', 'profiles.json'),
      JSON.stringify({
        profiles: {
          focused: {
            harness: 'claude',
            account: 'claude2',
            model: 'sonnet',
            effort: 'high',
            env: { SECRET_SHOULD_NOT_PROPAGATE: 'ignore' },
            access: 'trusted',
          },
        },
      })
    )
    const { run, create } = setup()
    expect(
      await run(
        '--name',
        'worker',
        '--brief',
        'brf_1',
        '--profile',
        'focused',
        '--model',
        'opus'
      )
    ).toBe(0)
    expect(create.mock.calls[0]![1].target).toEqual({
      harness: 'claude',
      account: 'claude2',
      model: 'opus',
      effort: 'high',
    })
  })

  it('rejects an unknown profile before creating an Execution', async () => {
    await writeFile(
      join(homeDir, '.876', 'profiles.json'),
      JSON.stringify({ profiles: {} })
    )
    const { run, create, call, lines } = setup()
    expect(
      await run('--name', 'worker', '--brief', 'brf_1', '--profile', 'missing')
    ).toBe(2)
    expect(lines.join('\n')).toContain('Unknown launch profile')
    expect(create).not.toHaveBeenCalled()
    expect(call).not.toHaveBeenCalled()
  })

  it('fails with the signed-out message and starts nothing when the account is signed out', async () => {
    const { run, lines } = setup({
      started: {
        ok: false,
        executionId: 'exe_child',
        code: 'auth-required',
        error: 'auth: ~/.claude-account2 on worker-2 is signed out',
      },
    })
    expect(await run(...acct('claude2'), '--name', 'n', '--', 'x')).toBe(1)
    expect(lines).toEqual([
      'auth: ~/.claude-account2 on worker-2 is signed out',
    ])
  })

  it('needs a calling Execution', async () => {
    const { run, create, lines } = setup({ parent: undefined })
    expect(await run(...acct('claude2'), '--name', 'n', '--', 'x')).toBe(2)
    expect(create).not.toHaveBeenCalled()
    expect(lines).toEqual([
      'No calling session was found, and the launch names no Issue or Brief whose orchestrator could be its parent. Pass --parent <id>, or run eight76 delegate where your session runs, with --machine <name of this machine>.',
    ])
  })

  it("runs a worker with no caller under the live orchestrator on its Brief's Issue and creates no session", async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', '')
    const lines: string[] = []
    const create = vi.fn().mockResolvedValue({
      data: { executionId: 'exe_child', runId: 'run_brief' },
      error: null,
    })
    const sessionStart = vi.fn()
    const list = vi.fn().mockResolvedValue({
      data: {
        sessions: [
          {
            id: 'agex_orch',
            title: 'Deliver it',
            issueId: 'iss_1',
            issueKey: 'PROJ-1',
            state: 'idle',
            identity: { role: 'orchestrator' },
            children: [],
          },
        ],
      },
      error: null,
    })
    const call = vi.fn().mockResolvedValue({
      ok: true,
      executionId: 'exe_child',
      route: 'claude2',
      state: 'running',
      warnings: [],
    })

    const code = await commandRun(
      env,
      { log: (line) => lines.push(line) },
      [...acct('claude2'), '--name', 'worker-1', '--brief', 'impbrf_1'],
      {
        cwd,
        parentExecutionId: async () => undefined,
        api: {
          organizationId: 'org_1',
          projects: {
            agentSessions: { start: sessionStart, list },
            delivery: {
              delegations: { create },
              briefs: {
                retrieve: vi.fn().mockResolvedValue({
                  data: { id: 'impbrf_1', runId: 'run_brief', title: 'Fix' },
                  error: null,
                }),
              },
              runs: {
                retrieve: vi.fn().mockResolvedValue({
                  data: {
                    id: 'run_brief',
                    projectId: 'prj_1',
                    issueId: 'iss_1',
                  },
                  error: null,
                }),
              },
            },
          },
        } as unknown as DelegationApi,
        client: async () => ({ call }),
      }
    )

    expect(code).toBe(0)
    expect(sessionStart).not.toHaveBeenCalled()
    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        briefId: 'impbrf_1',
        parentExecutionId: 'agex_orch',
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(lines[0]).toBe(
      'No calling session was found; this launch runs under agex_orch, the live orchestrator on its Issue.'
    )
  })

  describe('calling session from its harness reference (PROJ-210)', () => {
    const launch = async (argv: string[]) => {
      const lines: string[] = []
      const create = vi.fn().mockResolvedValue({
        data: { executionId: 'exe_child', runId: 'run_1' },
        error: null,
      })
      const sessionStart = vi.fn().mockResolvedValue({
        data: { session: { id: 'agex_caller' }, url: '', workerBrief: '' },
        error: null,
      })
      const call = vi.fn().mockResolvedValue({
        ok: true,
        executionId: 'exe_child',
        route: 'claude2',
        state: 'running',
        warnings: [],
      })
      const code = await commandRun(
        env,
        { log: (line) => lines.push(line) },
        argv,
        {
          cwd,
          parentExecutionId: async () => undefined,
          api: {
            organizationId: 'org_1',
            projects: {
              agentSessions: { start: sessionStart },
              delivery: {
                delegations: { create },
                briefs: {
                  retrieve: vi.fn().mockResolvedValue({
                    data: { id: 'impbrf_1', runId: 'run_1' },
                    error: null,
                  }),
                },
                runs: {
                  retrieve: vi.fn().mockResolvedValue({
                    data: { id: 'run_1', projectId: 'prj_1', issueId: 'iss_1' },
                    error: null,
                  }),
                },
              },
            },
          } as unknown as DelegationApi,
          client: async () => ({ call }),
        }
      )
      return { code, lines, sessionStart, create }
    }

    it('binds to the hooked caller session instead of a ghost parent', async () => {
      vi.stubEnv('PROJECTS_PARENT_SESSION', 'claude-code:sess-orch')
      try {
        const { code, lines, sessionStart, create } = await launch([
          ...acct('claude2'),
          '--name',
          'w',
          '--brief',
          'impbrf_1',
          '--json',
        ])
        expect(code).toBe(0)
        expect(sessionStart).toHaveBeenCalledWith(
          'org_1',
          expect.objectContaining({
            nativeRef: 'claude-code:sess-orch',
            identity: {
              role: 'orchestrator',
              source: 'observed',
              harness: 'claude-code',
            },
          }),
          expect.anything()
        )
        // The caller's session keeps its own Issue (or none); the Brief's
        // Issue is never borrowed for it.
        expect(sessionStart.mock.calls[0]![1]).not.toHaveProperty('issueKey')
        expect(sessionStart.mock.calls[0]![1]).toMatchObject({
          projectId: 'prj_1',
        })
        expect(create).toHaveBeenCalledWith(
          'org_1',
          expect.objectContaining({ parentExecutionId: 'agex_caller' }),
          expect.anything()
        )
        expect(JSON.parse(lines.at(-1)!).warnings).toBeUndefined()
      } finally {
        vi.unstubAllEnvs()
      }
    })

    it('binds the hooked caller session to the Issue it names with --issue', async () => {
      vi.stubEnv('PROJECTS_PARENT_SESSION', 'claude-code:sess-orch')
      try {
        const { code, sessionStart } = await launch([
          ...acct('claude2'),
          '--name',
          'w',
          '--brief',
          'impbrf_1',
          '--issue',
          'PROJ-7',
          '--json',
        ])
        expect(code).toBe(0)
        expect(sessionStart.mock.calls[0]![1]).toMatchObject({
          nativeRef: 'claude-code:sess-orch',
          issueKey: 'PROJ-7',
        })
      } finally {
        vi.unstubAllEnvs()
      }
    })
  })

  it('uses PROJECTS_PARENT_EXECUTION_ID over PROJECTS_EXECUTION_ID when no --parent flag is given', async () => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exe_fallback')
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', 'exe_parent_env')
    try {
      const lines: string[] = []
      const create = vi.fn().mockResolvedValue({
        data: { executionId: 'exe_child', runId: 'run_1' },
        error: null,
      })
      const call = vi.fn().mockResolvedValue({
        ok: true,
        executionId: 'exe_child',
        route: 'claude2',
        state: 'running',
        warnings: [],
      })
      const code = await commandRun(
        env,
        { log: (line) => lines.push(line) },
        [...acct('claude2'), '--name', 'p3', '--', 'Do it'],
        {
          cwd,
          api: {
            organizationId: 'org_1',
            projects: { delivery: { delegations: { create } } },
          } as unknown as DelegationApi,
          client: async () => ({ call }),
        }
      )
      expect(code).toBe(0)
      expect(create).toHaveBeenCalledWith(
        'org_1',
        expect.objectContaining({ parentExecutionId: 'exe_parent_env' }),
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      )
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('reports a failed Execution create', async () => {
    const { run, call, lines } = setup({
      created: {
        data: null,
        error: { code: 'projects/brief-not-found', message: 'Brief not found' },
      },
    })
    expect(await run(...acct('claude2'), '--name', 'n', '--brief', 'x')).toBe(1)
    expect(call).not.toHaveBeenCalled()
    expect(lines).toEqual(['Error [projects/brief-not-found]: Brief not found'])
  })

  it('prints usage for bad arguments without touching the API', async () => {
    const { run, create, lines } = setup()
    expect(await run('--name', 'n')).toBe(2)
    expect(create).not.toHaveBeenCalled()
    expect(lines[1]).toMatch(/^Usage: eight76 run/)
  })

  it('refuses an unknown account before creating an Execution for non-attach runs and forwards --worktree', async () => {
    const { run, create, lines } = setup()
    expect(
      await run('--account', 'missing-account', '--name', 'n', '--', 'Do it')
    ).toBe(1)
    expect(create).not.toHaveBeenCalled()
    expect(lines[0]).toContain('No install for account "missing-account"')

    const wt = setup()
    expect(
      await wt.run(
        ...acct('claude2'),
        '--name',
        'wt1',
        '--worktree',
        '--',
        'Do work'
      )
    ).toBe(0)
    expect(wt.call).toHaveBeenCalledWith(
      'delegation.start',
      expect.objectContaining({
        executionId: 'exe_child',
        worktree: true,
      }),
      120_000
    )
  })
})

describe('commandRun refused launches', () => {
  const launch = [...acct('claude2'), '--name', 'pair-no', '--', 'do it']
  const refusedWith = (endDetail: string) => ({
    parentExecutionId: 'exe_parent',
    status: 'failed',
    runtimeStatus: 'startup_failed',
    endReason: 'startup-failed',
    endDetail,
  })

  it.each([
    [
      'no local daemon is running',
      { client: async () => null },
      'No local daemon is running',
    ],
    [
      'the daemon connection throws',
      {
        client: async () => {
          throw new Error('socket permission denied')
        },
      },
      'socket permission denied',
    ],
    [
      'the daemon request fails',
      {
        client: async () => ({
          call: vi.fn().mockRejectedValue(new Error('request timed out')),
        }),
      },
      'Could not start pair-no: request timed out',
    ],
    [
      'the daemon refuses to start it',
      { started: { ok: false, error: 'The account is signed out.' } },
      'The account is signed out.',
    ],
  ])('ends the execution when %s', async (_step, options, detail) => {
    const { run, runtimeUpdate } = setup(options)
    await run(...launch).catch(() => undefined)

    expect(runtimeUpdate).toHaveBeenLastCalledWith(
      'org_1',
      'exe_child',
      refusedWith(expect.stringContaining(detail) as never)
    )
  })

  it('ends the execution when the attach worktree cannot be prepared', async () => {
    const { run, runtimeUpdate, startTmux } = setup()
    expect(await run('--attach', '--worktree', ...launch)).toBe(1)

    expect(startTmux).not.toHaveBeenCalled()
    expect(runtimeUpdate).toHaveBeenLastCalledWith(
      'org_1',
      'exe_child',
      refusedWith(expect.any(String) as never)
    )
  })

  const endedAtOnce = {
    state: 'ended',
    endReason: { reason: 'startup-failed', detail: 'Not signed in.' },
  }

  it('answers refused when the worker ended at once without a report', async () => {
    const { run, lines } = setup({ session: endedAtOnce })

    expect(await run('--json', ...launch)).toBe(1)
    expect(JSON.parse(lines.at(-1)!)).toEqual({
      ok: false,
      executionId: 'exe_child',
      state: 'refused',
      error: 'startup-failed: Not signed in.',
    })
  })

  it('does not wait for the start check with --no-confirm', async () => {
    const { run } = setup({ session: endedAtOnce })

    expect(await run('--no-confirm', ...launch)).toBe(0)
  })
})

describe('commandRun --attach', () => {
  it('launches interactive claude inside a named tmux session, records binding and watch, and prints tap: transcript', async () => {
    const { run, create, runtimeUpdate, call, tmuxCalls, lines } = setup()
    expect(
      await run(
        '--attach',
        ...acct('claude2'),
        '--name',
        'pair-claude',
        '--',
        'investigate bug'
      )
    ).toBe(0)

    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        parentExecutionId: 'exe_parent',
        task: 'investigate bug',
        target: { account: 'claude2', model: 'sonnet' },
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    expect(tmuxCalls).toHaveLength(1)
    const tmux = tmuxCalls[0]!
    expect(tmux.name).toBe('pair-claude')
    expect(tmux.cwd).toBe('/work')
    expect(tmux.command).toEqual([
      'claude',
      '--model',
      'sonnet',
      '--session-id',
      '11111111-1111-4111-8111-111111111111',
      'investigate bug',
    ])
    for (const forbidden of [
      '-p',
      '--output-format',
      'stream-json',
      '--verbose',
      '--json',
    ]) {
      expect(tmux.command).not.toContain(forbidden)
    }
    expect(tmux.setEnv).toMatchObject({
      PROJECTS_EXECUTION_ID: 'exe_child',
      PROJECTS_PARENT_SESSION: 'exe_parent',
      PROJECTS_ORGANIZATION_ID: 'org_1',
      PROJECTS_API_URL: 'https://projects.example.test',
      PROJECTS_RUN_ID: 'run_1',
      PROJECTS_DELEGATION_TOKEN: 'pjdt_secret_token',
      CLAUDE_CONFIG_DIR: '/home/dev/.claude-2',
    })
    expect(tmux.unsetEnv).toContain('API_876_SECRET_KEY')
    expect(tmux.unsetEnv).toContain('CLAUDECODE')
    expect(tmux.unsetEnv).toContain('PROJECTS_BRIEF_ID')

    expect(runtimeUpdate).toHaveBeenCalledWith('org_1', 'exe_child', {
      parentExecutionId: 'exe_parent',
      status: 'running',
      runtimeStatus: 'running',
      harness: 'claude-code',
      pid: 4321,
      pidStartTime: '987654',
      account: '/home/dev/.claude-2',
      model: 'sonnet',
      launchSelection: {
        source: 'run-attach',
        harness: 'claude-code',
        model: 'sonnet',
        account: 'claude2',
      },
      machineId: 'machine_test',
      metadata: {
        tmuxSession: 'pair-claude',
        attach: true,
        tap: 'transcript',
      },
    })
    expect(call).toHaveBeenCalledTimes(1)
    expect(call).toHaveBeenCalledWith('watch.register', {
      pid: 4321,
      startTime: '987654',
      executionId: 'exe_child',
      parentExecutionId: 'exe_parent',
      nativeRef: 'claude-code:11111111-1111-4111-8111-111111111111',
      cwd: '/work',
    })
    expect(lines).toEqual([
      'pair-claude: started in tmux session pair-claude as exe_child on route claude2·sonnet. Attach with: tmux attach -t pair-claude',
      'tap: transcript',
    ])
  })

  it('launches interactive codex without exec or --json when no prompt is passed', async () => {
    const { run, create, call, tmuxCalls, lines } = setup()
    expect(
      await run(
        '--attach',
        ...acct('codex1'),
        '--effort',
        'high',
        '--name',
        'pair-codex'
      )
    ).toBe(0)

    expect(create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        parentExecutionId: 'exe_parent',
        task: 'Interactive session',
        target: { account: 'codex1', model: 'gpt-5', effort: 'high' },
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )
    const tmux = tmuxCalls[0]!
    expect(tmux.command[0]).toBe('codex')
    expect(tmux.command).toContain('--model')
    expect(tmux.command).toContain('gpt-5')
    expect(tmux.command).toContain('model_reasoning_effort="high"')
    expect(tmux.command).not.toContain('exec')
    expect(tmux.command).not.toContain('--json')
    expect(
      tmux.command.some((arg) => arg.includes('PROJECTS_DELEGATION_TOKEN'))
    ).toBe(true)
    expect(call).toHaveBeenCalledWith('watch.register', {
      pid: 4321,
      startTime: '987654',
      executionId: 'exe_child',
      parentExecutionId: 'exe_parent',
      nativeRef: '',
      cwd: '/work',
    })
    expect(lines[1]).toBe('tap: transcript')
  })

  it('prints tap: process for attached harnesses without a transcript tailer', async () => {
    const oc = setup()
    expect(
      await oc.run(
        '--attach',
        ...acct('opencode1'),
        '--name',
        'pair-oc',
        '--',
        'check tests'
      )
    ).toBe(0)
    expect(oc.tmuxCalls[0]!.command).toEqual([
      'opencode',
      '--model',
      'claude-sonnet',
      'check tests',
    ])
    expect(oc.lines[1]).toBe('tap: process')

    const cline = setup()
    expect(
      await cline.run(
        '--attach',
        '--harness',
        'cline',
        '--model',
        'default',
        '--name',
        'pair-cline',
        '--json'
      )
    ).toBe(0)
    expect(JSON.parse(cline.lines[0]!)).toEqual({
      ok: true,
      executionId: 'exe_child',
      state: 'running',
      session: 'pair-cline',
      pid: 4321,
      tap: 'process',
    })
  })

  it('passes brief context and preamble when --attach uses --brief', async () => {
    const { run, call, tmuxCalls } = setup({
      created: {
        data: { executionId: 'exe_child', runId: 'run_1', briefId: 'brf_1' },
        error: null,
      },
      brief: {
        id: 'brf_1',
        key: 'BRF-1',
        title: 'Inspect logs',
        objective: 'Check parser',
        scopePaths: ['cli/src'],
        forbiddenPaths: [],
      },
    })
    expect(
      await run(
        '--attach',
        ...acct('claude2'),
        '--name',
        'pair-brief',
        '--brief',
        'brf_1',
        '--report',
        'rep.md'
      )
    ).toBe(0)
    const tmux = tmuxCalls[0]!
    expect(tmux.setEnv.PROJECTS_BRIEF_ID).toBe('brf_1')
    expect(tmux.command.at(-1)).toContain('BRF-1')
    expect(tmux.command.at(-1)).toContain('rep.md')
    expect(call).toHaveBeenCalledWith(
      'watch.register',
      expect.objectContaining({ briefId: 'brf_1' })
    )
  })

  it('fails before creating an execution if the attach account does not exist', async () => {
    const { run, create, startTmux, lines } = setup()
    expect(
      await run(
        '--attach',
        '--account',
        'missing-acct',
        '--model',
        'm',
        '--name',
        'pair'
      )
    ).toBe(1)
    expect(create).not.toHaveBeenCalled()
    expect(startTmux).not.toHaveBeenCalled()
    expect(lines[0]).toContain('No install for account "missing-acct"')
  })

  it('does not launch tmux when no daemon is running', async () => {
    const { run, startTmux, lines } = setup({ client: async () => null })
    expect(await run('--attach', ...acct('claude2'), '--name', 'pair')).toBe(1)
    expect(startTmux).not.toHaveBeenCalled()
    expect(lines[0]).toContain('No local daemon is running')
  })

  it('records startup_failed if tmux session creation fails', async () => {
    const { run, runtimeUpdate, call, lines } = setup({
      startTmux: async () => {
        throw new Error('duplicate session: pair-dup')
      },
    })
    expect(
      await run('--attach', ...acct('claude2'), '--name', 'pair-dup')
    ).toBe(1)
    expect(call).not.toHaveBeenCalled()
    expect(runtimeUpdate).toHaveBeenCalledWith('org_1', 'exe_child', {
      parentExecutionId: 'exe_parent',
      status: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
      endDetail: 'duplicate session: pair-dup',
    })
    expect(lines).toEqual(['duplicate session: pair-dup'])
  })

  it('surfaces LaunchResult string errors and marks startup_failed when token issuance fails', async () => {
    const { run, runtimeUpdate, startTmux, lines } = setup({ token: null })
    expect(
      await run('--attach', ...acct('claude2'), '--name', 'pair-tok')
    ).toBe(1)
    expect(startTmux).not.toHaveBeenCalled()
    expect(runtimeUpdate).toHaveBeenCalledWith('org_1', 'exe_child', {
      parentExecutionId: 'exe_parent',
      status: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
      endDetail: 'Could not issue delegation token for pair-tok: token denied',
    })
    expect(lines).toEqual([
      'Could not issue delegation token for pair-tok: token denied',
    ])
  })

  it('cleans up tmux session and marks startup_failed when startTime is unavailable', async () => {
    const { run, runtimeUpdate, killTmux, call, lines } = setup({
      startTmux: async () => ({ pid: 4321, startTime: null }),
    })
    expect(
      await run('--attach', ...acct('claude2'), '--name', 'pair-gone')
    ).toBe(1)
    expect(killTmux).toHaveBeenCalledWith('pair-gone')
    expect(call).not.toHaveBeenCalled()
    expect(runtimeUpdate).toHaveBeenCalledWith('org_1', 'exe_child', {
      parentExecutionId: 'exe_parent',
      status: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
      endDetail:
        'Attached process 4321 for pair-gone exited before registration.',
    })
    expect(lines).toEqual([
      'Attached process 4321 for pair-gone exited before registration.',
    ])
  })

  it('cleans up tmux session and marks startup_failed when watch.register rejects', async () => {
    const failingClient = async () => ({
      call: vi.fn().mockRejectedValue(new Error('socket closed')),
    })
    const { run, runtimeUpdate, killTmux, lines } = setup({
      client: failingClient,
    })
    expect(
      await run('--attach', ...acct('claude2'), '--name', 'pair-reg')
    ).toBe(1)
    expect(killTmux).toHaveBeenCalledWith('pair-reg')
    expect(runtimeUpdate).toHaveBeenLastCalledWith('org_1', 'exe_child', {
      parentExecutionId: 'exe_parent',
      status: 'failed',
      runtimeStatus: 'startup_failed',
      endReason: 'startup-failed',
      endDetail: 'Could not register pair-reg with local daemon: socket closed',
    })
    expect(lines).toEqual([
      'Could not register pair-reg with local daemon: socket closed',
    ])
  })

  it('does not record the requested model in the model cache merely because tmux started', async () => {
    const tempHome = await mkdtemp(join(tmpdir(), '876-run-attach-cache-'))
    await writeAccountsConfig(tempHome, accountsFor())
    try {
      const ctx = setup()
      const customEnv = {
        homeDir: tempHome,
        pathDirs: ['/usr/bin'],
        platform: 'linux',
        pathSeparator: ':',
      } as unknown as HostEnvironment
      const code = await commandRun(
        customEnv,
        { log: (line) => ctx.lines.push(line) },
        [
          '--attach',
          ...acct('claude2'),
          '--name',
          'pair-no-cache',
          '--',
          'check',
        ],
        {
          cwd,
          api: {
            organizationId: 'org_1',
            projects: {
              delivery: {
                delegations: { create: ctx.create },
                delegation: { runtimeUpdate: ctx.runtimeUpdate },
                briefs: { retrieve: ctx.briefRetrieve },
              },
            },
            launch: { issueDelegationToken: ctx.issueDelegationToken },
          } as unknown as DelegationApi,
          parentExecutionId: async () => 'exe_parent',
          client: async () => ({ call: ctx.call }),
          startTmux: ctx.startTmux,
          killTmux: ctx.killTmux,
          machineId: async () => 'machine_test',
          sessionId: () => '11111111-1111-4111-8111-111111111111',
        }
      )
      expect(code).toBe(0)
      const cacheFiles = await readdir(join(tempHome, '.876', 'cache')).catch(
        () => []
      )
      expect(cacheFiles).toEqual([])
    } finally {
      await rm(tempHome, { recursive: true, force: true })
    }
  })
})

describe('interactive command and tmux arg builders', () => {
  it('strips stream and headless flags from extra install args and supports trusted access and agy -i prompt', () => {
    expect(
      buildInteractiveHarnessCommand({
        harness: 'claude',
        model: 'opus',
        access: 'trusted',
        extraArgs: [
          '-p',
          '--output-format',
          'stream-json',
          '--verbose',
          '--add-dir',
          '/extra',
        ],
        prompt: 'hello',
      })
    ).toEqual([
      'claude',
      '--model',
      'opus',
      '--dangerously-skip-permissions',
      '--add-dir',
      '/extra',
      'hello',
    ])

    expect(
      buildInteractiveHarnessCommand({
        harness: 'agy',
        model: 'gemini-3',
        prompt: 'open session',
      })
    ).toEqual(['agy', '--model', 'gemini-3', '-i', 'open session'])
  })

  it('builds tmux args with -e for injected vars and -u on env for stripped vars', () => {
    const argv = buildTmuxSessionArgs({
      name: 'pair-1',
      cwd: '/work/repo',
      command: ['claude', '--model', 'sonnet', 'hello world'],
      setEnv: { PROJECTS_DELEGATION_TOKEN: 'secret_tok' },
      unsetEnv: ['CLAUDECODE'],
    })
    expect(argv).toEqual([
      'new-session',
      '-d',
      '-P',
      '-F',
      '#{pane_pid}',
      '-s',
      'pair-1',
      '-c',
      '/work/repo',
      '-e',
      'PROJECTS_DELEGATION_TOKEN=secret_tok',
      '--',
      'env',
      '-u',
      'CLAUDECODE',
      'claude',
      '--model',
      'sonnet',
      'hello world',
    ])
  })
})

describe('callingIdentity', () => {
  it('takes the harness from the caller ref', () => {
    expect(callingIdentity('codex:thread', {})).toEqual({
      role: 'orchestrator',
      source: 'observed',
      harness: 'codex',
    })
  })

  it('falls back to the harness the command runs under', () => {
    expect(callingIdentity(undefined, { CLAUDECODE: '1' })).toEqual({
      role: 'orchestrator',
      source: 'observed',
      harness: 'claude-code',
    })
  })

  it('reports no harness only when nothing names one', () => {
    expect(callingIdentity(undefined, {})).toEqual({
      role: 'orchestrator',
      source: 'reported',
    })
  })
})

describe('eight76 run places an orchestrator by its role', () => {
  const env = { PROJECTS_PARENT_SESSION: 'claude-code:sess-orch' }
  beforeEach(() => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
  })

  it('records the caller as launcher and starts the orchestrator with no parent', async () => {
    const {
      run,
      create,
      tmuxCalls,
      issueDelegationToken,
      call,
      runtimeUpdate,
    } = setup()

    expect(
      await run(
        '--attach',
        ...acct('claude2'),
        '--name',
        'own',
        '--brief',
        'impbrf_1',
        '--type',
        'orchestrator'
      )
    ).toBe(0)

    expect(create.mock.calls[0]![1]).toMatchObject({
      independent: true,
      parentExecutionId: 'exe_parent',
      role: 'orchestrator',
    })
    expect(tmuxCalls[0]!.setEnv).not.toHaveProperty('PROJECTS_PARENT_SESSION')
    expect(tmuxCalls[0]!.env.PROJECTS_PARENT_SESSION).toBeUndefined()
    expect(tmuxCalls[0]!.unsetEnv).toContain('PROJECTS_PARENT_SESSION')
    expect(
      issueDelegationToken.mock.calls[0]![1].createdByExecutionId
    ).toBeUndefined()
    expect(runtimeUpdate.mock.calls[0]![2].parentExecutionId).toBeUndefined()
    const watch = call.mock.calls.find(
      ([method]) => method === 'watch.register'
    )
    expect(watch![1].parentExecutionId).toBeUndefined()
  })

  it('launches an orchestrator with no calling session and starts none for it', async () => {
    vi.stubEnv('PROJECTS_PARENT_SESSION', '')
    const { run, create } = setup({ parent: undefined })

    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'own',
        '--brief',
        'impbrf_1',
        '--type',
        'orchestrator'
      )
    ).toBe(0)

    expect(create.mock.calls[0]![1]).toMatchObject({ independent: true })
    expect(create.mock.calls[0]![1]).not.toHaveProperty('parentExecutionId')
  })

  it('nests an orchestrator under --parent', async () => {
    const { run, create } = setup()

    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'nested',
        '--brief',
        'impbrf_1',
        '--type',
        'orchestrator',
        '--parent',
        'exe_other'
      )
    ).toBe(0)

    expect(create.mock.calls[0]![1]).not.toHaveProperty('independent')
    expect(create.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'exe_other',
    })
  })

  it('refuses an orchestrator with no Brief or Issue of its own', async () => {
    const { run, create, lines } = setup()

    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'o',
        '--type',
        'orchestrator',
        '--',
        'Do it'
      )
    ).toBe(2)
    expect(lines).toEqual([
      'An orchestrator needs --brief <id> or --issue <key> to stand on its own. To launch it under a session, pass --parent <id>.',
    ])
    expect(create).not.toHaveBeenCalled()
  })

  it('sends the prompt given with a Brief as the launch instructions', async () => {
    const { run, create } = setup()

    expect(
      await run(
        ...acct('claude2'),
        '--name',
        'w',
        '--brief',
        'impbrf_1',
        '--',
        'Merge main first.'
      )
    ).toBe(0)
    expect(create.mock.calls[0]![1]).toMatchObject({
      briefId: 'impbrf_1',
      continuationNote: 'Merge main first.',
    })
    expect(create.mock.calls[0]![1]).not.toHaveProperty('task')
  })

  it('refuses --independent by name', () => {
    expect(
      parseRunArgs(['--name', 'n', '--brief', 'b', '--independent'], cwd)
    ).toEqual({ error: 'Unknown option --independent.' })
  })
})
