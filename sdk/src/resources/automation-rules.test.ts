import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../request.js', () => ({ request: vi.fn() }))

import { request } from '../request.js'
import { buildRuntime } from '../runtime.js'
import {
  automationPreviewSchema,
  automationRuleListSchema,
  automationRuleSchema,
  automationRunListSchema,
  automationTestSchema,
  deletedSchema,
} from '../types.js'
import { createAutomationRulesResource } from './automation-rules.js'

import { testCredential } from '../test-credential.js'

describe('automation-rules resource', () => {
  const resource = createAutomationRulesResource(
    buildRuntime({
      baseUrl: 'http://localhost:4030',
      credential: testCredential().credential,
    })
  )
  const requestMock = vi.mocked(request)

  beforeEach(() => requestMock.mockReset())

  it('previews a sample development event without writing', async () => {
    const input = {
      trigger: 'development.pull-request.merged' as const,
      projectId: 'prj_1',
      targetBranch: 'main',
    }
    await resource.preview('org 1', input)
    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/automation-rules/preview',
        body: input,
        signal: undefined,
      },
      automationPreviewSchema
    )
  })

  it('parses shadow runs and development rule fields', () => {
    expect(
      automationRuleSchema.parse({
        object: 'projects.automation-rule',
        id: 'r',
        projectId: null,
        name: 'n',
        enabled: false,
        trigger: 'development.pull-request.merged',
        conditions: [],
        actions: [{ type: 'no-action' }],
        hasWebhookSecret: false,
        mode: 'shadow',
        priority: 2,
        teamId: null,
        developmentConditions: {
          targetBranch: { type: 'regex', value: 'release/.*' },
        },
        createdAt: 1,
        updatedAt: 1,
      }).mode
    ).toBe('shadow')
    expect(
      automationRunListSchema.parse({
        object: 'list',
        has_more: false,
        total_count: null,
        url: '/x',
        data: [
          {
            object: 'projects.automation-run',
            id: 'a',
            ruleId: 'r',
            eventId: 'e',
            status: 'SHADOW_ONLY',
            errorCode: null,
            attempt: 1,
            responseCode: null,
            startedAt: 1,
            finishedAt: 1,
            durationMs: 0,
          },
        ],
      }).data[0]?.status
    ).toBe('SHADOW_ONLY')
  })

  it('lists rules', async () => {
    await resource.list('org 1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/automation-rules',
        signal: undefined,
      },
      automationRuleListSchema
    )
  })

  it('creates rules', async () => {
    const input = {
      name: 'R',
      trigger: 'work-item.created' as const,
      actions: [{ type: 'notify' as const, userId: 'u', title: 't' }],
    }
    await resource.create('org 1', input)

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/automation-rules',
        body: input,
        signal: undefined,
      },
      automationRuleSchema
    )
  })

  it('retrieves rules by id', async () => {
    await resource.retrieve('org 1', 'arl/1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/automation-rules/arl%2F1',
        signal: undefined,
      },
      automationRuleSchema
    )
  })

  it('updates rules by id', async () => {
    await resource.update('org 1', 'arl/1', { enabled: false })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'PATCH',
        path: '/v1/organizations/org%201/automation-rules/arl%2F1',
        body: { enabled: false },
        signal: undefined,
      },
      automationRuleSchema
    )
  })

  it('removes rules by id', async () => {
    await resource.remove('org 1', 'arl/1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'DELETE',
        path: '/v1/organizations/org%201/automation-rules/arl%2F1',
        signal: undefined,
      },
      deletedSchema
    )
  })

  it('lists runs for a rule', async () => {
    await resource.listRuns('org 1', 'arl/1')

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'GET',
        path: '/v1/organizations/org%201/automation-rules/arl%2F1/runs',
        signal: undefined,
      },
      automationRunListSchema
    )
  })

  it('dry-runs rules against a subject', async () => {
    await resource.test('org 1', 'arl/1', { subjectId: 'iss_1' })

    expect(requestMock).toHaveBeenCalledWith(
      expect.anything(),
      {
        method: 'POST',
        path: '/v1/organizations/org%201/automation-rules/arl%2F1/test',
        body: { subjectId: 'iss_1' },
        signal: undefined,
      },
      automationTestSchema
    )
  })
})
