import { describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from '../env.js'
import { commandReparent } from './reparent-command.js'

const env = { homeDir: '/home/dev' } as HostEnvironment

function setup(
  answer:
    | { data: { id: string; parentId: string | null }; error: null }
    | { data: null; error: { message: string } }
) {
  const lines: string[] = []
  const update = vi.fn(async () => answer)
  const api = {
    organizationId: 'org_1',
    projects: { agentSessions: { update } },
  } as never
  return {
    lines,
    update,
    out: { log: (line: string) => lines.push(line) },
    api,
  }
}

const stored = (parentId: string | null) =>
  ({ data: { id: 'agex_worker', parentId }, error: null }) as const

describe('eight76 reparent', () => {
  it('moves the session under --parent and reports the stored parent as JSON', async () => {
    const { lines, update, out, api } = setup(stored('agex_p'))
    expect(
      await commandReparent(
        env,
        out,
        ['--parent', 'agex_p', 'agex_worker', '--json'],
        { api }
      )
    ).toBe(0)
    expect(update).toHaveBeenCalledWith('org_1', 'agex_worker', {
      parentId: 'agex_p',
    })
    expect(JSON.parse(lines[0]!)).toEqual({
      ok: true,
      executionId: 'agex_worker',
      parentExecutionId: 'agex_p',
    })
  })

  it('detaches the session with --root', async () => {
    const { lines, update, out, api } = setup(stored(null))
    expect(
      await commandReparent(env, out, ['agex_worker', '--root'], { api })
    ).toBe(0)
    expect(update).toHaveBeenCalledWith('org_1', 'agex_worker', {
      parentId: null,
    })
    expect(lines).toEqual(['agex_worker now runs at the top level.'])
  })

  it('fails when the API stored another parent than the one asked for', async () => {
    const { lines, out, api } = setup(stored('agex_old'))
    expect(
      await commandReparent(env, out, ['agex_worker', '--root'], { api })
    ).toBe(1)
    expect(lines).toEqual([
      'The API kept agex_worker under agex_old, not the top level.',
    ])
  })

  it.each([
    [['agex_worker'], []],
    [['agex_worker', '--parent'], []],
    [['agex_worker', '--parent', 'agex_p', '--root'], []],
    [
      ['agex_worker', '--independent'],
      ['Unknown option --independent for reparent.'],
    ],
  ])('prints the usage and exits with 2 for %j', async (args, before) => {
    const { lines, update, out, api } = setup(stored(null))
    expect(await commandReparent(env, out, args, { api })).toBe(2)
    expect(lines).toEqual([
      ...before,
      'Usage: eight76 reparent <executionId> (--parent <executionId> | --root) [--json]',
    ])
    expect(update).not.toHaveBeenCalled()
  })

  it('reports the API refusal', async () => {
    const { lines, out, api } = setup({
      data: null,
      error: { message: 'not allowed' },
    })
    expect(
      await commandReparent(env, out, ['agex_worker', '--parent', 'agex_p'], {
        api,
      })
    ).toBe(1)
    expect(lines).toEqual(['Error: not allowed'])
  })
})
