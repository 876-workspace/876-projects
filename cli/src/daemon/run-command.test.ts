import { describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import type { DelegationApi } from './delegations.js'
import { commandRun, parseRunArgs, type RunDeps } from './run-command.js'

const env = { homeDir: '/home/dev' } as unknown as HostEnvironment
const cwd = '/work'

function setup(
  options: {
    started?: unknown
    created?: unknown
    parent?: string | undefined
  } = {}
) {
  const lines: string[] = []
  const create = vi
    .fn()
    .mockResolvedValue(
      options.created ?? { data: { executionId: 'exe_child' }, error: null }
    )
  const call = vi.fn().mockResolvedValue(
    options.started ?? {
      ok: true,
      executionId: 'exe_child',
      profile: 'claude2',
      state: 'running',
      warnings: [],
    }
  )
  const deps: RunDeps = {
    cwd,
    api: {
      organizationId: 'org_1',
      projects: { delivery: { delegations: { create } } },
    } as unknown as DelegationApi,
    parentExecutionId: async () =>
      'parent' in options ? options.parent : 'exe_parent',
    client: async () => ({ call }),
  }
  return {
    lines,
    create,
    call,
    run: (...argv: string[]) =>
      commandRun(env, { log: (line) => lines.push(line) }, argv, deps),
  }
}

describe('parseRunArgs', () => {
  it('takes a profile, name, cwd, brief, report and the prompt after --', () => {
    expect(
      parseRunArgs(
        [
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
      profile: 'claude2',
      name: 'p3',
      cwd: '/work/repo',
      report: 'out/report.md',
      maxRuntimeMs: 600000,
      json: false,
      prompt: 'Do the work',
    })
  })

  it('takes a harness and model instead of a profile', () => {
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
        ],
        cwd
      )
    ).toMatchObject({ harness: 'codex', model: 'gpt-5', brief: 'brf_1' })
  })

  it.each([
    [
      ['--name', 'n', '--', 'x'],
      'Name a profile, or pass --harness and --model.',
    ],
    [['claude2', '--', 'x'], '--name is required.'],
    [['claude2', '--name', 'n'], 'Pass --brief <id> or the prompt after --.'],
    [
      [
        'claude2',
        '--harness',
        'codex',
        '--model',
        'm',
        '--name',
        'n',
        '--',
        'x',
      ],
      'Use a profile, or --harness with --model, not both.',
    ],
    [
      ['claude2', '--name', 'n', '--bogus', '--', 'x'],
      'Unknown option --bogus.',
    ],
    [['claude2', '--name'], '--name needs a value.'],
    [
      ['claude2', '--name', 'n', '--max-runtime', 'soon', '--', 'x'],
      '--max-runtime takes milliseconds.',
    ],
  ])('rejects %j', (argv, error) => {
    expect(parseRunArgs(argv, cwd)).toEqual({ error })
  })
})

describe('commandRun', () => {
  it('creates the child Execution and has the daemon start it with the report path', async () => {
    const { run, create, call, lines } = setup()
    expect(
      await run('claude2', '--name', 'p3', '--report', 'r.md', '--', 'Do it')
    ).toBe(0)
    expect(create).toHaveBeenCalledWith('org_1', {
      parentExecutionId: 'exe_parent',
      title: 'p3',
      task: 'Do it',
      target: { profile: 'claude2' },
    })
    expect(call).toHaveBeenCalledWith('delegation.start', {
      executionId: 'exe_child',
      cwd: '/work',
      reportPath: 'r.md',
    })
    expect(lines).toEqual([
      'p3: started as exe_child on profile claude2. You will get a notice when it ends and when its report is ready.',
    ])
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
    expect(create.mock.calls[0]![1]).toEqual({
      parentExecutionId: 'exe_parent',
      title: 'n',
      briefId: 'brf_1',
      target: { harness: 'claude', model: 'sonnet' },
    })
  })

  it('fails with the signed-out message and starts nothing when the account is signed out', async () => {
    const { run, lines } = setup({
      started: {
        ok: false,
        executionId: 'exe_child',
        code: 'auth-required',
        error: 'auth: ~/.claude-account2 on claudebox is signed out',
      },
    })
    expect(await run('claude2', '--name', 'n', '--', 'x')).toBe(1)
    expect(lines).toEqual([
      'auth: ~/.claude-account2 on claudebox is signed out',
    ])
  })

  it('needs a calling Execution', async () => {
    const { run, create, lines } = setup({ parent: undefined })
    expect(await run('claude2', '--name', 'n', '--', 'x')).toBe(2)
    expect(create).not.toHaveBeenCalled()
    expect(lines[0]).toMatch(/No calling execution found/)
  })

  it('reports a failed Execution create', async () => {
    const { run, call, lines } = setup({
      created: { data: null, error: { message: 'Brief not found' } },
    })
    expect(await run('claude2', '--name', 'n', '--brief', 'x')).toBe(1)
    expect(call).not.toHaveBeenCalled()
    expect(lines).toEqual(['Error: Brief not found'])
  })

  it('prints usage for bad arguments without touching the API', async () => {
    const { run, create, lines } = setup()
    expect(await run('--name', 'n')).toBe(2)
    expect(create).not.toHaveBeenCalled()
    expect(lines[1]).toMatch(/^Usage: eight76 run/)
  })
})
