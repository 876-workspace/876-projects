import { describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'
import { commandExecutions } from './executions-command.js'

const env: HostEnvironment = {
  homeDir: '/tmp/none',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
}

const apiWith = (retrieve: ReturnType<typeof vi.fn>) => async () =>
  ({
    organizationId: 'org_1',
    projects: { agentSessions: { retrieve } },
  }) as never

describe('eight76 executions show', () => {
  it('names a missing Execution and prints usage without an id', async () => {
    const retrieve = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'not_found', message: 'Execution not found' },
    })
    const lines: string[] = []
    const out = { log: (line: string) => lines.push(line) }
    expect(
      await commandExecutions(env, out, ['show', 'agex_x'], apiWith(retrieve))
    ).toBe(1)
    expect(lines[0]).toBe(
      'Could not read Execution agex_x: Execution not found'
    )
    expect(await commandExecutions(env, out, ['show'], apiWith(retrieve))).toBe(
      2
    )
  })
})
