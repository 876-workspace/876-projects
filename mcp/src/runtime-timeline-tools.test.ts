import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import { CALLER_EXECUTION_ENV } from './authorization.js'
import { textOf } from './handlers.test-fixtures.js'
import {
  handleExecutionRollupGet,
  handleExecutionTimelineGet,
} from './runtime-timeline-tools.js'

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
        data: overrides.timeline ?? {
          executionId: 'agex_1',
          runId: 'imprun_1',
          turns: [],
          entries: [],
          nextCursor: null,
          hasMore: false,
        },
        error: null,
      })),
      turns: vi.fn(async () => ({
        data: overrides.turns ?? [],
        error: null,
      })),
      items: vi.fn(async () => ({
        data: overrides.items ?? {
          items: [],
          nextCursor: null,
          hasMore: false,
        },
        error: null,
      })),
      taskRollups: vi.fn(async () => ({
        data: overrides.rollups ?? [],
        error: null,
      })),
      observer: vi.fn(async () => ({
        data: overrides.observer ?? {
          object: 'projects.observer-status',
          executionId: 'agex_1',
          observer: null,
          bindingGeneration: null,
          capabilities: [],
          recognizedByClass: {},
          projection: null,
        },
        error: null,
      })),
    },
  }
  return client as unknown as ProjectsOperatorClient
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('execution_timeline.get', () => {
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

describe('execution_rollup.get', () => {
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
    expect(client.runtime.taskRollups).toHaveBeenCalledWith('org_1', 'imprun_1')
  })
})
