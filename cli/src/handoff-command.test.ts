import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'
import { commandHandoff, parsePhaseNumbers } from './handoff-command.js'

const env: HostEnvironment = {
  homeDir: '/tmp/none',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
}
const NOW = 1_900_000_000
const FAKE_KEY = 'pjho_EXAMPLE-KEY-NOT-REAL'

const ok = <T>(data: T) => ({ data, error: null })
const failed = (code: string, message: string) => ({
  data: null,
  error: { code, message },
})
const list = <T>(data: T[], has_more = false) =>
  ok({ object: 'list', data, has_more })

const brief = (number: number, overrides: Record<string, unknown> = {}) => ({
  id: `brf_${number}`,
  key: `PRJ-B${number}`,
  title: `Work ${number}`,
  kind: 'implementation',
  status: 'ready',
  closedAt: null,
  position: 1,
  ...overrides,
})

const item = (position: number, overrides: Record<string, unknown> = {}) => ({
  position,
  briefId: `brf_${position}`,
  briefKey: `PRJ-B${position}`,
  title: `Work ${position}`,
  issueKey: null,
  issueKeys: [],
  status: 'waiting',
  executionId: null,
  message: null,
  messageAt: null,
  startedAt: null,
  finishedAt: null,
  pullRequestUrl: null,
  awaitingReview: false,
  ...overrides,
})

const handoff = (overrides: Record<string, unknown> = {}) => ({
  object: 'projects.work-handoff',
  id: 'who_1',
  projectId: 'prj_1',
  projectKey: 'PRJ',
  planId: 'plan_1',
  title: 'Faster search',
  harness: 'claude-duet',
  harnessName: 'Claude Duet',
  model: 'model-1',
  status: 'open',
  closeReason: null,
  key: { lastFour: 'xxxx', expiresAt: NOW + 7 * 86_400, state: 'active' },
  createdByUserId: null,
  createdByExecutionId: null,
  lastContactAt: null,
  createdAt: NOW,
  closedAt: null,
  items: [item(1), item(2)],
  ...overrides,
})

/** Phases 1 and 2 are open, 3 is closed, 4 has no Brief and 5 is documentation. */
const planBriefs: Record<string, unknown[]> = {
  phase_1: [brief(1)],
  phase_2: [brief(2)],
  phase_3: [brief(3, { status: 'completed', closedAt: NOW })],
  phase_4: [],
  phase_5: [brief(5, { kind: 'documentation' })],
}

function setup(baseUrl = 'https://projects-api.example.test/') {
  const workHandoffs = {
    create: vi.fn(async (_org: string, input: { withKey: boolean }) =>
      ok({
        handoff: handoff(input.withKey ? {} : { key: null }),
        key: input.withKey ? FAKE_KEY : null,
      })
    ),
    list: vi.fn(async () => list([handoff()])),
    retrieve: vi.fn(async (): Promise<unknown> => ok(handoff())),
    replaceKey: vi.fn(async () => ok({ handoff: handoff(), key: FAKE_KEY })),
    revokeKey: vi.fn(async () => ok(handoff())),
    close: vi.fn(async () =>
      ok(
        handoff({
          status: 'closed',
          closeReason: 'closed',
          items: [
            item(1, { status: 'finished' }),
            item(2, { status: 'released' }),
          ],
        })
      )
    ),
  }
  const identifyOutside = vi.fn(async () =>
    ok({
      number: 453,
      title: 'Fix search',
      agentName: 'Grok Bot',
      model: 'model-1',
      issueKeys: ['PRJ-9'],
    })
  )
  const projects = {
    projects: {
      list: vi.fn(async () => list([{ id: 'prj_1', key: 'PRJ' }])),
    },
    plans: {
      list: vi.fn(async () =>
        list([
          {
            id: 'plan_1',
            slug: 'faster-search',
            sourceFolder: 'faster-search',
          },
          { id: 'plan_2', slug: 'other', sourceFolder: null },
        ])
      ),
      retrieve: vi.fn(async () =>
        ok({ id: 'plan_1', sourceFolder: 'faster-search' })
      ),
      phases: {
        list: vi.fn(async () =>
          list(
            [3, 1, 2, 4, 5].map((number) => ({
              id: `phase_${number}`,
              number,
              position: number,
            }))
          )
        ),
      },
    },
    delivery: {
      workHandoffs: { ...workHandoffs, identifyOutside },
      phases: {
        briefs: vi.fn(async (_org: string, id: string) =>
          list(planBriefs[id] ?? [])
        ),
      },
    },
  }
  const stdout: string[] = []
  const stderr: string[] = []
  const run = (...args: string[]) =>
    commandHandoff(
      env,
      {
        log: (line) => void stdout.push(line),
        error: (line) => void stderr.push(line),
      },
      args,
      {
        resolveApi: async () =>
          ({ baseUrl, organizationId: 'org_1', projects }) as never,
        cwd: folder,
        readRemote: async () =>
          'https://user:secret@github.com/Example/Repository.git',
        now: () => NOW,
      }
    )
  return {
    workHandoffs,
    identifyOutside,
    projects,
    run,
    stdout: () => stdout.join('\n'),
    stderr: () => stderr.join('\n'),
  }
}

let folder: string
beforeEach(() => {
  vi.stubEnv('PROJECTS_EXECUTION_ID', '')
  folder = mkdtempSync(join(tmpdir(), 'handoff-command-'))
  mkdirSync(join(folder, '.876'))
  writeFileSync(
    join(folder, '.876/project.json'),
    JSON.stringify({ organization: 'org', project: 'PRJ', profile: 'default' })
  )
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(folder, { recursive: true, force: true })
})

const FOR_AGENT = ['--agent', 'claude-duet', '--model', 'model-1']

describe('parsePhaseNumbers', () => {
  it.each([
    ['1-6', [1, 2, 3, 4, 5, 6]],
    ['1,3', [1, 3]],
    ['2', [2]],
    ['3, 1-2, 2', [3, 1, 2]],
    ['4-4', [4]],
  ])('reads %s', (value, numbers) =>
    expect(parsePhaseNumbers(value)).toEqual(numbers)
  )

  it.each(['', '0', '1-', '-2', '3-1', 'one', '1,,2', '1.5', '1;2'])(
    'refuses "%s"',
    (value) => expect(() => parsePhaseNumbers(value)).toThrow('phase numbers')
  )
})

describe('eight76 handoff create', () => {
  it.each(['claude-duet', 'cloud-agent'])(
    'leaves the model to Projects for %s',
    async (agent) => {
      const t = setup()

      expect(await t.run('create', '--brief', 'brf_1', '--agent', agent)).toBe(
        0
      )

      expect(t.workHandoffs.create).toHaveBeenCalledWith('org_1', {
        briefIds: ['brf_1'],
        harness: agent,
        withKey: true,
      })
    }
  )

  it('takes every open Brief, leaves out closed and documentation ones, and prints only the prompt', async () => {
    const t = setup()
    const code = await t.run(
      'create',
      '--plan',
      'faster-search',
      ...FOR_AGENT,
      '--branch',
      'feature/faster-search'
    )
    expect(code).toBe(0)
    expect(t.workHandoffs.create).toHaveBeenCalledWith('org_1', {
      briefIds: ['brf_1', 'brf_2'],
      harness: 'claude-duet',
      model: 'model-1',
      withKey: true,
    })
    expect(t.stdout()).toMatch(
      /^Repository: example\/repository\nIntegration branch: feature\/faster-search\nPlan folder: plans\/faster-search\n/
    )
    expect(t.stdout()).toContain(
      'export H=https://projects-api.example.test/handoff'
    )
    expect(t.stdout()).toContain(`export K=${FAKE_KEY}`)
    expect(t.stdout().trimEnd()).toMatch(/anything that is unfinished\.$/)
    expect(t.stdout()).not.toContain('secret')
    expect(t.stderr()).toContain('Left out phase 3: Work 3 (PRJ-B3), closed.')
    expect(t.stderr()).toContain(
      'Left out phase 5: Work 5 (PRJ-B5), documentation.'
    )
    expect(t.stderr()).toContain(
      "Allow this host in the agent's network settings: projects-api.example.test"
    )
    expect(t.stderr()).not.toContain(FAKE_KEY)
  })

  it('takes the phases it is given, the documentation Brief too', async () => {
    const t = setup()
    expect(
      await t.run(
        'create',
        '--plan',
        'faster-search',
        '--briefs',
        '5,1-2',
        '--days',
        '3',
        ...FOR_AGENT
      )
    ).toBe(0)
    expect(t.workHandoffs.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        briefIds: ['brf_5', 'brf_1', 'brf_2'],
        expiresInDays: 3,
      })
    )
    expect(t.stderr()).toContain('names no integration branch')
  })

  it('names the phases that have Briefs when one asked for has none', async () => {
    const t = setup()
    expect(
      await t.run(
        'create',
        '--plan',
        'faster-search',
        '--briefs',
        '4',
        ...FOR_AGENT
      )
    ).toBe(1)
    expect(t.stderr()).toContain('Phase 4 has no Brief. The plan has:')
    expect(t.stderr()).toContain('Phase 1: Work 1 (PRJ-B1)')
    expect(t.stderr()).toContain('Phase 5: Work 5 (PRJ-B5)')
    expect(t.stdout()).toBe('')
    expect(t.workHandoffs.create).not.toHaveBeenCalled()
  })

  it('refuses a closed Brief asked for by its phase', async () => {
    const t = setup()
    expect(
      await t.run(
        'create',
        '--plan',
        'faster-search',
        '--briefs',
        '1-3',
        ...FOR_AGENT
      )
    ).toBe(1)
    expect(t.stderr()).toContain('Brief PRJ-B3 (Work 3) is already closed.')
    expect(t.workHandoffs.create).not.toHaveBeenCalled()
  })

  it('takes named Briefs in order without reading a plan or project', async () => {
    const t = setup()
    rmSync(join(folder, '.876'), { recursive: true })
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_parent')
    expect(
      await t.run(
        'create',
        '--brief',
        'brf_2',
        '--brief',
        'brf_1',
        ...FOR_AGENT
      )
    ).toBe(0)
    expect(t.workHandoffs.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        briefIds: ['brf_2', 'brf_1'],
        createdByExecutionId: 'agex_parent',
      })
    )
    expect(t.projects.plans.phases.list).not.toHaveBeenCalled()
  })

  it.each([
    'http://localhost:4000',
    'http://127.0.0.1:4000',
    'http://[::1]:4000',
  ])('refuses to make a key for %s', async (baseUrl) => {
    const t = setup(baseUrl)
    expect(await t.run('create', '--brief', 'brf_1', ...FOR_AGENT)).toBe(1)
    expect(t.stderr()).toBe('A cloud agent cannot reach this Projects server.')
    expect(await t.run('key', 'who_1')).toBe(1)
    expect(t.workHandoffs.create).not.toHaveBeenCalled()
    expect(t.workHandoffs.replaceKey).not.toHaveBeenCalled()
    expect(t.stdout()).toBe('')
  })

  it('hands work off without a key, also from a local server', async () => {
    const t = setup('http://localhost:4000')
    expect(
      await t.run('create', '--brief', 'brf_1', '--no-key', ...FOR_AGENT)
    ).toBe(0)
    expect(t.workHandoffs.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ withKey: false })
    )
    expect(t.stdout()).toContain('Projects cannot hear from you.')
    expect(t.stdout()).not.toContain('localhost')
    expect(t.stderr()).not.toContain('network settings')
  })

  it('prints the handoff and prompt as JSON', async () => {
    const t = setup()
    expect(
      await t.run('create', '--brief', 'brf_1', ...FOR_AGENT, '--json')
    ).toBe(0)
    const printed = JSON.parse(t.stdout())
    expect(Object.keys(printed)).toEqual(['handoff', 'prompt'])
    expect(printed.prompt).toContain(FAKE_KEY)
    expect(JSON.stringify(printed.handoff)).not.toContain(FAKE_KEY)
  })

  it('still prints the prompt when the plan cannot be read, since the key shows once', async () => {
    const t = setup()
    t.projects.plans.retrieve.mockResolvedValueOnce(
      failed('projects/plan-not-found', 'Plan not found.') as never
    )
    expect(await t.run('create', '--brief', 'brf_1', ...FOR_AGENT)).toBe(0)
    expect(t.stdout()).toContain(FAKE_KEY)
    expect(t.stdout()).not.toContain('Plan folder:')
    expect(t.stderr()).toContain('Could not read the plan (Plan not found.)')
  })

  it('reports what the API refuses', async () => {
    const t = setup()
    t.workHandoffs.create.mockResolvedValueOnce(
      failed(
        'projects/work-handoff-brief-taken',
        'Codex cloud has PRJ-B1.'
      ) as never
    )
    expect(await t.run('create', '--brief', 'brf_1', ...FOR_AGENT)).toBe(1)
    expect(t.stderr()).toBe(
      'Could not hand the work to Claude Duet: Codex cloud has PRJ-B1.'
    )
    expect(t.stdout()).toBe('')
  })

  it('names a plan it cannot find', async () => {
    const t = setup()
    expect(await t.run('create', '--plan', 'missing', ...FOR_AGENT)).toBe(1)
    expect(t.stderr()).toBe('Plan missing was not found.')
  })

  it.each([
    [['--plan', 'a', '--brief', 'b', ...FOR_AGENT], 'not both'],
    [FOR_AGENT, 'Pass --plan <slug> or --brief <id>'],
    [
      ['--brief', 'b', '--briefs', '1', ...FOR_AGENT],
      '--briefs goes with --plan',
    ],
    [
      ['--brief', 'b', '--model', 'm'],
      '--agent takes codex-cloud or claude-duet or grok-bot or cloud-agent',
    ],
    [['--brief', 'b', '--agent', 'other', '--model', 'm'], '--agent takes'],
    [['--brief', 'b', '--agent', 'codex-cloud'], '--model needs a value'],
    [['--brief', 'b', '--agent', 'grok-bot'], '--model needs a value'],
    [['--brief', '--agent', 'claude-duet'], '--brief needs a value'],
    [['--brief', 'b', ...FOR_AGENT, '--days', '31'], 'from 1 to 30'],
    [['--brief', 'b', ...FOR_AGENT, '--days', '0'], 'from 1 to 30'],
    [['--brief', 'b', ...FOR_AGENT, '--key', 'x'], 'Unknown option --key'],
    [['extra', '--brief', 'b', ...FOR_AGENT], 'Usage: eight76 handoff'],
    [
      ['--plan', 'faster-search', '--briefs', '6-1', ...FOR_AGENT],
      'phase numbers',
    ],
  ])('refuses %j as bad input', async (args, message) => {
    const t = setup()
    expect(await t.run('create', ...args)).toBe(2)
    expect(t.stderr()).toContain(message)
    expect(t.stdout()).toBe('')
    expect(t.workHandoffs.create).not.toHaveBeenCalled()
  })

  it('asks for a project when the folder names none', async () => {
    const t = setup()
    rmSync(join(folder, '.876'), { recursive: true })
    expect(await t.run('create', '--plan', 'faster-search', ...FOR_AGENT)).toBe(
      2
    )
    expect(t.stderr()).toContain('pass --project <KEY>')
    expect(
      await t.run(
        'create',
        '--plan',
        'faster-search',
        '--project',
        'prj',
        ...FOR_AGENT
      )
    ).toBe(0)
  })
})

describe('the other handoff commands', () => {
  it('lists open handoffs, or all of them', async () => {
    const t = setup()
    t.workHandoffs.list.mockResolvedValueOnce(
      list([
        handoff({
          lastContactAt: NOW - 25 * 60,
          items: [item(1, { status: 'finished' }), item(2)],
        }),
      ])
    )
    expect(await t.run('list')).toBe(0)
    expect(t.workHandoffs.list).toHaveBeenCalledWith('org_1', { state: 'open' })
    expect(t.stdout()).toBe(
      'who_1  Claude Duet  Faster search  1 of 2 finished  last update 25 minutes ago'
    )
    expect(await t.run('list', '--all')).toBe(0)
    expect(t.workHandoffs.list).toHaveBeenLastCalledWith('org_1', {
      state: 'all',
    })
  })

  it('shows each item with its message and pull request', async () => {
    const t = setup()
    t.workHandoffs.retrieve.mockResolvedValueOnce(
      ok(
        handoff({
          lastContactAt: NOW - 30,
          items: [
            item(1, {
              status: 'finished',
              pullRequestUrl: 'https://github.com/example/repository/pull/7',
            }),
            item(2, {
              status: 'blocked',
              message: 'The database is missing',
              messageAt: NOW - 7200,
            }),
          ],
        })
      )
    )
    expect(await t.run('show', 'who_1')).toBe(0)
    expect(t.stdout().split('\n')).toEqual([
      'Faster search (who_1)',
      'Agent: Claude Duet, model-1',
      'State: open',
      'Key: ends in xxxx, works until 2030-03-24',
      'Last update: just now',
      '1. Work 1 (PRJ-B1): finished',
      '   https://github.com/example/repository/pull/7',
      '2. Work 2 (PRJ-B2): blocked',
      '   The database is missing (2 hours ago)',
    ])
  })

  it('replaces the key and prints the prompt again', async () => {
    const t = setup()
    expect(await t.run('key', 'who_1', '--days', '2')).toBe(0)
    expect(t.workHandoffs.replaceKey).toHaveBeenCalledWith('org_1', 'who_1', {
      expiresInDays: 2,
    })
    expect(t.stdout()).toMatch(/^Repository: /)
    expect(t.stdout()).toContain(FAKE_KEY)
    expect(t.stderr()).toContain('The key before this one no longer works.')
    expect(t.stderr()).not.toContain(FAKE_KEY)
  })

  it('revokes the key and closes the handoff', async () => {
    const t = setup()
    expect(await t.run('revoke', 'who_1')).toBe(0)
    expect(t.workHandoffs.revokeKey).toHaveBeenCalledWith('org_1', 'who_1')
    expect(t.stdout()).toBe(
      'The key of Faster search no longer works. The handoff stays open.'
    )
    expect(await t.run('close', 'who_1')).toBe(0)
    expect(t.workHandoffs.close).toHaveBeenCalledWith('org_1', 'who_1')
    expect(t.stdout()).toContain(
      'Closed Faster search. 1 Brief can go to another agent.'
    )
  })

  it.each(['list', 'show', 'revoke', 'close'])(
    'prints %s as JSON without a key',
    async (command) => {
      const t = setup()
      expect(
        await t.run(command, ...(command === 'list' ? [] : ['who_1']), '--json')
      ).toBe(0)
      expect(() => JSON.parse(t.stdout())).not.toThrow()
      expect(t.stdout()).not.toContain(FAKE_KEY)
    }
  )

  it.each(['show', 'key', 'revoke', 'close'])(
    'needs an id for %s',
    async (command) => {
      const t = setup()
      expect(await t.run(command)).toBe(2)
      expect(t.stderr()).toContain('Usage: eight76 handoff')
    }
  )

  it('names a handoff that does not exist', async () => {
    const t = setup()
    t.workHandoffs.retrieve.mockResolvedValueOnce(
      failed('projects/work-handoff-not-found', 'Handoff not found.')
    )
    expect(await t.run('show', 'who_9')).toBe(1)
    expect(t.stderr()).toBe('Could not read handoff who_9: Handoff not found.')
  })

  it('prints usage for an unknown command and asks for a login without credentials', async () => {
    const stderr: string[] = []
    const out = {
      log: vi.fn(),
      error: (line: string) => void stderr.push(line),
    }
    expect(await commandHandoff(env, out, ['send'])).toBe(2)
    expect(
      await commandHandoff(env, out, ['list'], { resolveApi: async () => null })
    ).toBe(1)
    expect(stderr.at(-1)).toContain('eight76 login')
    expect(out.log).not.toHaveBeenCalled()
  })
})

describe('eight76 handoff identify', () => {
  const PULL = 'https://github.com/example/repository/pull/453'

  it('sends the agent, model and Issue of a pull request', async () => {
    const t = setup()

    expect(
      await t.run(
        'identify',
        PULL,
        '--agent',
        'grok-bot',
        '--model',
        'model-1',
        '--issue',
        'PRJ-9'
      )
    ).toBe(0)

    expect(t.identifyOutside).toHaveBeenCalledWith('org_1', {
      pullRequestUrl: PULL,
      agent: 'grok-bot',
      model: 'model-1',
      issue: 'PRJ-9',
    })
    expect(t.stdout()).toBe('#453 Fix search  Grok Bot, model-1  PRJ-9')
  })

  it('needs an agent', async () => {
    const t = setup()

    expect(await t.run('identify', PULL)).toBe(2)

    expect(t.identifyOutside).not.toHaveBeenCalled()
  })
})
