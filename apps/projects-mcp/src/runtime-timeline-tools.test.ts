import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import { CALLER_EXECUTION_ENV } from './authorization'
import { textOf } from './handlers.test-fixtures'
import {
  handleExecutionItemsList,
  handleExecutionRollupGet,
  handleExecutionTimelineGet,
  handleExecutionTurnsList,
  handleObserverStatusGet,
} from './runtime-timeline-tools'

const config: Config = {
  apiUrl: 'https://projects.example.test',
  secretKey: 'test-secret',
  organizationId: 'org_1',
}

function createClient(overrides: Record<string, unknown> = {}) {
  const client = {
    delivery: {
      executions: {
        retrieve: vi.fn(async () => ({
          data: {
            id: 'agex_1',
            runId: 'imprun_1',
            status: 'running',
          },
          error: null,
        })),
      },
    },
    runtime: {
      timeline: vi.fn(async () => ({
        data:
          overrides.timeline ??
          ({
            executionId: 'agex_1',
            runId: 'imprun_1',
            turns: [],
            entries: [],
            nextCursor: null,
            hasMore: false,
          }),
        error: null,
      })),
      turns: vi.fn(async () => ({
        data: overrides.turns ?? [],
        error: null,
      })),
      items: vi.fn(async () => ({
        data:
          overrides.items ??
          ({ items: [], nextCursor: null, hasMore: false }),
        error: null,
      })),
      taskRollups: vi.fn(async () => ({
        data: overrides.rollups ?? [],
        error: null,
      })),
      observer: vi.fn(async () => ({
        data:
          overrides.observer ??
          ({
            object: 'projects.observer-status',
            executionId: 'agex_1',
            observer: null,
            bindingGeneration: null,
            capabilities: [],
            recognizedByClass: {},
            projection: null,
          }),
        error: null,
      })),
    },
  }
  return client as unknown as ProjectsOperatorClient
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('execution_timeline_get', () => {
  it('reads the timeline with filters for the target execution', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()

    const result = await handleExecutionTimelineGet(client, config, {
      kinds: ['tool_call'],
      limit: 10,
    })
    const payload = JSON.parse(textOf(result))
    expect(payload.executionId).toBe('agex_1')
    expect(client.runtime.timeline).toHaveBeenCalledWith('org_1', 'agex_1', {
      kinds: ['tool_call'],
      limit: 10,
    })
  })

  it('rejects invalid arguments without calling the API', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()
    const result = await handleExecutionTimelineGet(client, config, {
      limit: 5000,
    })
    expect(textOf(result)).toContain('validation/invalid-arguments')
    expect(client.runtime.timeline).not.toHaveBeenCalled()
  })
})

describe('execution_turns_list', () => {
  it('lists turns for the calling execution by default', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient({
      turns: [{ id: 'exturn_1', stopReason: 'completed' }],
    })

    const result = await handleExecutionTurnsList(client, config, {})
    const payload = JSON.parse(textOf(result))
    expect(payload).toHaveLength(1)
    expect(client.runtime.turns).toHaveBeenCalledWith('org_1', 'agex_1')
  })
})

describe('execution_items_list', () => {
  it('passes turn and cursor filters through', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()

    await handleExecutionItemsList(client, config, {
      executionId: 'agex_1',
      turnId: 'exturn_1',
      cursor: '1010:exitem_1',
    })
    expect(client.runtime.items).toHaveBeenCalledWith('org_1', 'agex_1', {
      turnId: 'exturn_1',
      cursor: '1010:exitem_1',
    })
  })
})

describe('execution_rollup_get', () => {
  it('resolves the execution run before reading rollups', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient({
      rollups: [{ taskId: 'itask_1', derived: true }],
    })

    const result = await handleExecutionRollupGet(client, config, {})
    const payload = JSON.parse(textOf(result))
    expect(payload).toHaveLength(1)
    expect(client.delivery.executions.retrieve).toHaveBeenCalledWith(
      'org_1',
      'agex_1'
    )
    expect(client.runtime.taskRollups).toHaveBeenCalledWith(
      'org_1',
      'imprun_1'
    )
  })
})

describe('observer_status_get', () => {
  it('reads observer status for the target execution', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()

    const result = await handleObserverStatusGet(client, config, {
      executionId: 'agex_1',
    })
    const payload = JSON.parse(textOf(result))
    expect(payload.executionId).toBe('agex_1')
    expect(client.runtime.observer).toHaveBeenCalledWith('org_1', 'agex_1')
  })

  it('forbids non-orchestrators from inspecting other executions', async () => {
    vi.stubEnv(CALLER_EXECUTION_ENV, 'agex_1')
    const client = createClient()

    const result = await handleObserverStatusGet(
      client,
      { ...config, profile: 'worker' },
      {
        executionId: 'agex_2',
      }
    )
    expect(textOf(result)).toContain('auth/forbidden-capability')
    expect(client.runtime.observer).not.toHaveBeenCalled()
  })
})
