import { describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from '../env.js'
import { commandReparent } from './reparent-command.js'

const env = { homeDir: '/home/dev' } as HostEnvironment

function setup(error: { message: string } | null = null) {
  const lines: string[] = []
  const update = vi.fn(async () =>
    error ? { data: null, error } : { data: { id: 'agex_worker' }, error: null }
  )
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

describe('eight76 reparent (PROJ-210)', () => {
  it('moves the worker under the calling session by default', async () => {
    const { lines, update, out, api } = setup()
    const calling = vi.fn(async () => 'agex_orch')
    expect(
      await commandReparent(env, out, ['agex_worker'], {
        api,
        callingExecutionId: calling,
      })
    ).toBe(0)
    expect(calling).toHaveBeenCalledWith(undefined)
    expect(update).toHaveBeenCalledWith('org_1', 'agex_worker', {
      parentId: 'agex_orch',
    })
    expect(lines).toEqual(['agex_worker now runs under agex_orch.'])
  })

  it('passes an explicit --parent and reports JSON', async () => {
    const { lines, update, out, api } = setup()
    expect(
      await commandReparent(
        env,
        out,
        ['--parent', 'agex_p', 'agex_worker', '--json'],
        { api, callingExecutionId: async (explicit) => explicit ?? null }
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

  it('reports the API refusal and usage errors', async () => {
    const { lines, out, api } = setup({ message: 'not allowed' })
    expect(
      await commandReparent(env, out, ['agex_worker'], {
        api,
        callingExecutionId: async () => 'agex_orch',
      })
    ).toBe(1)
    expect(lines.at(-1)).toBe('Error: not allowed')
    expect(await commandReparent(env, out, [], { api })).toBe(2)
    expect(
      await commandReparent(env, out, ['agex_worker'], {
        api,
        callingExecutionId: async () => null,
      })
    ).toBe(2)
    expect(
      await commandReparent(env, out, ['agex_worker'], {
        api,
        callingExecutionId: async () => 'agex_worker',
      })
    ).toBe(2)
  })
})
