import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { IssueDeliveryProjection } from '@876/projects/contracts'

import { config, createClient, textOf } from './handlers.test-fixtures.js'
import { handleIssueDeliveryProjection } from './handlers.js'

const projection: IssueDeliveryProjection = {
  issueId: 'iss_1',
  identifier: 'PROJ-1',
  workflowState: 'todo',
  deliveryState: 'completed-evidence',
  evidence: {
    activeRunIds: [],
    completedRunIds: ['imprun_1'],
    openPullRequests: [],
    mergedPullRequests: ['https://example.test/pr/1'],
    verificationPassed: 2,
    verificationFailed: 0,
    semanticTasksPending: 0,
    semanticTasksCompleted: 3,
    reportsPresent: true,
  },
  acceptance: { declared: true, requiredVerifications: [], satisfied: true },
  scope: ['apps/api'],
  unattributed: [],
  attributionStatus: 'unavailable',
  drift: 'workflow-behind-delivery',
  recommendedTransition: {
    from: 'todo',
    to: 'done',
    reasonCode: 'evidence-complete',
  },
}

describe('issue delivery projection handler', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('reads the projection for the referenced issue', async () => {
    const forIssueSpy = vi
      .spyOn(client.delivery.issueProjection, 'forIssue')
      .mockResolvedValueOnce({ data: projection, error: null })

    const result = await handleIssueDeliveryProjection(client, config, {
      ref: 'PROJ-1',
    })

    expect(forIssueSpy).toHaveBeenCalledWith('org_test_123', 'PROJ-1')
    const text = textOf(result)
    expect(text).toContain('PROJ-1 run state: completed-evidence')
    expect(text).toContain('workflow: todo')
    expect(text).toContain('Drift: workflow-behind-delivery')
    expect(text).toContain('Recommended: todo -> done (evidence-complete)')
    expect(result.structuredContent).toEqual({ projection })
  })

  it('rejects an empty ref without calling the API', async () => {
    const forIssueSpy = vi.spyOn(client.delivery.issueProjection, 'forIssue')

    await handleIssueDeliveryProjection(client, config, { ref: '  ' })

    expect(forIssueSpy).not.toHaveBeenCalled()
  })

  it('passes API errors through', async () => {
    vi.spyOn(client.delivery.issueProjection, 'forIssue').mockResolvedValueOnce(
      {
        data: null,
        error: { code: 'projects/issue-not-found', message: 'missing' },
      }
    )

    const result = await handleIssueDeliveryProjection(client, config, {
      ref: 'PROJ-404',
    })

    expect(textOf(result)).toContain('projects/issue-not-found')
  })
})
