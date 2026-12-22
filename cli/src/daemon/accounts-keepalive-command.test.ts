import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_KEEP_ALIVE_SETTINGS } from '@876/projects/accounts'

import {
  commandAccountKeepAlive,
  parseKeepAliveArgs,
  type AccountKeepAliveDeps,
} from './accounts-keepalive-command.js'
import { createBucketMap } from './buckets.js'

const host = {
  homeDir: '/nonexistent-keepalive-home',
  pathDirs: [],
  platform: 'linux' as const,
  pathSeparator: ':',
}

function setup(
  offered: string[] | null = ['claude-haiku-5-5'],
  accountRef = 'ref1'
) {
  const lines: string[] = []
  const updateKeepAlive = vi.fn(
    async (_org: string, _ref: string, body: unknown) => ({
      data: { keepAlive: body, offeredModelsRecorded: false },
      error: null,
    })
  )
  const retrieve = vi.fn(async () => ({
    data: { keepAlive: DEFAULT_KEEP_ALIVE_SETTINGS, instances: [] },
    error: null,
  }))
  const deps: AccountKeepAliveDeps = {
    api: async () => ({
      organizationId: 'org',
      projects: {
        delivery: { accounts: { retrieve, updateKeepAlive } },
      } as never,
    }),
    accounts: async () => [{ accountRef, harness: 'claude' } as never],
    offeredModels: async () => offered,
    buckets: createBucketMap(),
  }
  const run = (args: string[]) =>
    commandAccountKeepAlive(
      host,
      { log: (m: string) => lines.push(m) },
      args,
      deps
    )
  return { run, lines, updateKeepAlive }
}

describe('eight76 accounts keepalive flags', () => {
  it('reads every flag, with several times after --at or --at repeated', () => {
    const expected = {
      target: 'claude',
      json: false,
      changes: {
        enabled: true,
        policy: 'schedule',
        model: 'm',
        effort: 'low',
        schedule: ['06:00', '11:30'],
      },
    }
    const head = ['claude', '--enable', '--policy', 'schedule']
    const tail = ['--model', 'm', '--effort', 'low']
    expect(
      parseKeepAliveArgs([...head, '--at', '06:00', '11:30', ...tail])
    ).toEqual(expected)
    expect(
      parseKeepAliveArgs([...head, ...tail, '--at', '06:00', '--at', '11:30'])
    ).toEqual(expected)
    expect(parseKeepAliveArgs(['claude'])).toEqual({
      target: 'claude',
      json: false,
      changes: {},
    })
  })

  it.each([
    [[]],
    [['--enable']],
    [['claude', '--enable', '--disable']],
    [['claude', '--policy', 'sometimes']],
    [['claude', '--at', '25:00']],
    [['claude', '--model']],
    [['claude', '--wat']],
  ])('refuses %j', (args) => {
    expect(parseKeepAliveArgs(args)).toHaveProperty('error')
  })
})

describe('eight76 accounts keepalive', () => {
  it('prints the setting with the suggested ping and saves nothing', async () => {
    const { run, lines, updateKeepAlive } = setup()
    expect(await run(['ref1'])).toBe(0)
    expect(lines[0]).toContain('enabled=no policy=after-reset model=-')
    expect(lines[1]).toContain('--model claude-haiku-5-5 --effort low')
    expect(updateKeepAlive).not.toHaveBeenCalled()
  })

  it('takes the first 12 characters of a reference as that account', async () => {
    const full = `ffcf86c807cd${'a'.repeat(52)}`
    const { run, updateKeepAlive } = setup(undefined, full)
    expect(await run([full.slice(0, 12), '--enable'])).toBe(0)
    expect(updateKeepAlive).toHaveBeenCalledWith('org', full, expect.anything())
  })

  it('never fills the model from the suggestion when saving', async () => {
    const { run, updateKeepAlive } = setup()
    expect(await run(['ref1', '--enable'])).toBe(0)
    expect(updateKeepAlive).toHaveBeenCalledWith('org', 'ref1', {
      ...DEFAULT_KEEP_ALIVE_SETTINGS,
      enabled: true,
    })
  })

  it('refuses a model the account does not offer, listing the offered ones', async () => {
    const { run, lines, updateKeepAlive } = setup(['a-model', 'b-model'])
    expect(await run(['ref1', '--model', 'c-model'])).toBe(1)
    expect(lines[0]).toContain('c-model')
    expect(lines[0]).toContain('a-model, b-model')
    expect(updateKeepAlive).not.toHaveBeenCalled()
  })

  it('saves an unchecked model when nothing lists the offered ones, and says so', async () => {
    const { run, lines } = setup(null)
    expect(await run(['ref1', '--model', 'c-model', '--json'])).toBe(0)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      keepAlive: { model: 'c-model' },
      modelChecked: false,
    })
  })
})
