import { describe, expect, it, vi } from 'vitest'
import type { HostEnvironment } from './env.js'
import { commandExecutions } from './executions-command.js'

const env: HostEnvironment = {
  homeDir: '/tmp/none',
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
}

const session = {
  id: 'agex_1',
  parentId: null,
  title: 'Fix the heartbeat',
  stage: 'done',
  executionStatus: 'completed',
  state: 'ended',
  identity: {
    harness: { value: 'claude', source: 'reported' },
    harnessVersion: { value: null, source: null },
    model: { value: 'claude-sonnet-5-5', source: 'reported' },
    reasoningEffort: { value: null, source: null },
    role: null,
  },
  runtime: null,
  startedAt: '2026-12-20T10:00:00Z',
  endedAt: '2026-12-20T10:30:00Z',
  endReason: null,
  report: null,
  summary: 'Heartbeat accepted again',
  children: [{ id: 'agex_2' }],
}

const apiWith = (retrieve: ReturnType<typeof vi.fn>) => async () =>
  ({
    organizationId: 'org_1',
    projects: { agentSessions: { retrieve } },
  }) as never

describe('eight76 executions show', () => {
  it('prints one Execution in lines, or as JSON without its children', async () => {
    const retrieve = vi.fn().mockResolvedValue({ data: session, error: null })
    const lines: string[] = []
    const out = { log: (line: string) => lines.push(line) }
    expect(await commandExecutions(env, out, ['show', 'agex_1'], apiWith(retrieve))).toBe(0)
    expect(retrieve).toHaveBeenCalledWith('org_1', 'agex_1')
    expect(lines).toContain('Runtime: no binding recorded')
    expect(lines).toContain('Parent: none (root)')
    expect(lines).toContain('Summary: Heartbeat accepted again')

    const json: string[] = []
    await commandExecutions(env, { log: (line) => json.push(line) }, ['show', 'agex_1', '--json'], apiWith(retrieve))
    expect(JSON.parse(json[0]!)).not.toHaveProperty('children')
  })

  it('names a missing Execution and prints usage without an id', async () => {
    const retrieve = vi.fn().mockResolvedValue({
      data: null,
      error: { code: 'not_found', message: 'Execution not found' },
    })
    const lines: string[] = []
    const out = { log: (line: string) => lines.push(line) }
    expect(await commandExecutions(env, out, ['show', 'agex_x'], apiWith(retrieve))).toBe(1)
    expect(lines[0]).toBe('Could not read Execution agex_x: Execution not found')
    expect(await commandExecutions(env, out, ['show'], apiWith(retrieve))).toBe(2)
  })
})
