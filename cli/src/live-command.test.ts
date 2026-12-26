import { describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'
import { commandLive, LIVE_USAGE } from './live-command.js'

const env = {
  homeDir: '/tmp/none',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
} as HostEnvironment

const list = (data: unknown[] = []) => ({
  data: { object: 'list', url: '/live', has_more: false, data },
  error: null,
})
const notFound = {
  data: null,
  error: { code: 'live/not-found', message: 'Not found' },
}

function fakeApi() {
  const orchestrators = vi.fn().mockResolvedValue(list())
  const agents = vi.fn().mockResolvedValue(list())
  const todos = vi.fn().mockResolvedValue(list())
  return {
    orchestrators,
    agents,
    todos,
    api: {
      organizationId: 'org',
      projects: {
        live: {
          orchestrators: { list: orchestrators, agents },
          agents: { todos },
        },
      },
    } as never,
  }
}

async function run(args: string[], api: ReturnType<typeof fakeApi>['api']) {
  const lines: string[] = []
  const code = await commandLive(
    env,
    { log: (line) => lines.push(line) },
    args,
    { api }
  )
  return { code, text: lines.join('\n') }
}

describe('eight76 live', () => {
  it('asks for the orchestrators with the filters of the first level', async () => {
    const fake = fakeApi()

    const result = await run(
      [
        '--team',
        '--project',
        'prj_1',
        '--machine',
        'mach_hz',
        '--harness',
        'codex',
        '--limit',
        '5',
        '--after',
        'agex_1',
        '--expand',
        'data.goal',
      ],
      fake.api
    )

    expect(result).toEqual({ code: 0, text: 'No agents running.' })
    expect(fake.orchestrators).toHaveBeenCalledWith(
      'org',
      {
        scope: 'team',
        project: 'prj_1',
        machine: 'mach_hz',
        harness: 'codex',
        limit: 5,
        starting_after: 'agex_1',
        expand: ['data.goal'],
      },
      expect.anything()
    )
    expect(fake.agents).not.toHaveBeenCalled()
  })

  it('asks for the agents of an orchestrator', async () => {
    const fake = fakeApi()

    const result = await run(
      ['agex_1', '--state', 'running', '--state', 'queued'],
      fake.api
    )

    expect(result).toEqual({ code: 0, text: 'No agents.' })
    expect(fake.agents).toHaveBeenCalledWith(
      'org',
      'agex_1',
      { state: ['running', 'queued'] },
      expect.anything()
    )
    expect(fake.todos).not.toHaveBeenCalled()
  })

  it('reads the todos of an id that is not an orchestrator', async () => {
    const fake = fakeApi()
    fake.agents.mockResolvedValue(notFound)

    const result = await run(['agex_2'], fake.api)

    expect(result).toEqual({ code: 0, text: 'No todos.' })
    expect(fake.todos).toHaveBeenCalledWith(
      'org',
      'agex_2',
      {},
      expect.anything()
    )
  })

  it('reads the todos at once with --todos', async () => {
    const fake = fakeApi()

    await run(['agex_2', '--todos', '--after', 'task_4'], fake.api)

    expect(fake.agents).not.toHaveBeenCalled()
    expect(fake.todos).toHaveBeenCalledWith(
      'org',
      'agex_2',
      { starting_after: 'task_4' },
      expect.anything()
    )
  })

  it("refuses the options of a list of agents for an agent's id", async () => {
    const fake = fakeApi()
    fake.agents.mockResolvedValue(notFound)

    for (const args of [
      ['agex_2', '--state', 'running'],
      ['agex_2', '--after', 'agex_3'],
      ['agex_2', '--expand', 'data.report'],
    ])
      expect(await run(args, fake.api)).toEqual({ code: 2, text: LIVE_USAGE })
  })

  it('says when an id is no live agent', async () => {
    const fake = fakeApi()
    fake.agents.mockResolvedValue(notFound)
    fake.todos.mockResolvedValue(notFound)

    for (const args of [['agex_9'], ['agex_9', '--state', 'failed']])
      expect(await run(args, fake.api)).toEqual({
        code: 1,
        text: 'No live agent agex_9, or you cannot read its Project.',
      })
  })

  it('prints the list object of the API with --json', async () => {
    const fake = fakeApi()
    const answer = {
      object: 'list',
      url: '/live',
      has_more: false,
      cursor: 'lc_1',
      data: [],
    }
    fake.orchestrators.mockResolvedValue({ data: answer, error: null })

    const result = await run(['--json'], fake.api)

    expect(result.text).toBe(JSON.stringify(answer, null, 2))
  })

  it('prints the message of a failed request', async () => {
    const fake = fakeApi()
    fake.orchestrators.mockResolvedValue({
      data: null,
      error: { code: 'projects/invalid-request', message: 'Invalid limit' },
    })

    expect(await run(['--limit', '900'], fake.api)).toEqual({
      code: 1,
      text: 'Could not read the live view: Invalid limit.',
    })
  })

  it('refuses unknown arguments, missing values and options of another level', async () => {
    for (const args of [
      ['--machine'],
      ['--machine', '--team'],
      ['--everyone'],
      ['--limit', 'ten'],
      ['--todos'],
      ['--state', 'running'],
      ['--expand', 'goal'],
      ['--expand', 'data.report'],
      ['agex_1', '--team'],
      ['agex_1', '--state', 'stalled'],
      ['agex_1', '--expand', 'data.goal'],
      ['agex_1', '--todos', '--state', 'running'],
      ['agex_1', 'agex_2'],
    ])
      expect((await run(args, null as never)).code, args.join(' ')).toBe(2)
    expect((await run([], null as never)).code).toBe(1)
  })
})
