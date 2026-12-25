import { beforeEach, describe, expect, it, vi } from 'vitest'

import { config, createClient, textOf } from './handlers.test-fixtures.js'
import { handleIssueDeliveryProjection } from './handlers.js'

describe('issue delivery projection handler', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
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
