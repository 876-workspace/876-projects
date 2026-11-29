import { describe, expect, it, vi } from 'vitest'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import {
  handleIssueDependencyDelete,
  handleIssueMarkDuplicate,
  handleIssueRelationCreate,
  handleIssueRelationDelete,
} from './handlers.js'

describe('issue link MCP handlers', () => {
  it('creates relations through the SDK service and enforces write capability', async () => {
    const { client } = createClient()
    const create = vi
      .spyOn(client.issueRelations, 'create')
      .mockResolvedValue({ data: { id: 'rel_1' } as never, error: null })
    const args = {
      issue: mockIssue.id,
      targetIssueId: 'iss_2',
      type: 'relates-to',
    }
    expect(
      (await handleIssueRelationCreate(client, config, args)).isError
    ).toBeFalsy()
    expect(create).toHaveBeenCalledWith(config.organizationId, mockIssue.id, {
      targetIssueId: 'iss_2',
      type: 'relates-to',
      actorUserId: config.defaultUserId,
    })
    expect(
      (
        await handleIssueRelationCreate(
          client,
          { ...config, scopes: ['projects:read'] },
          args
        )
      ).isError
    ).toBe(true)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('removes relations and dependencies through their SDK services', async () => {
    const { client } = createClient()
    const removed = { id: 'link_1' } as never
    const relationDelete = vi
      .spyOn(client.issueRelations, 'delete')
      .mockResolvedValue({ data: removed, error: null })
    const dependencyDelete = vi
      .spyOn(client.issueDependencies, 'delete')
      .mockResolvedValue({ data: removed, error: null })
    const args = { issue: mockIssue.id, id: 'link_1' }
    expect(
      (await handleIssueRelationDelete(client, config, args)).isError
    ).toBeFalsy()
    expect(
      (await handleIssueDependencyDelete(client, config, args)).isError
    ).toBeFalsy()
    expect(relationDelete).toHaveBeenCalledWith(
      config.organizationId,
      mockIssue.id,
      'link_1'
    )
    expect(dependencyDelete).toHaveBeenCalledWith(
      config.organizationId,
      mockIssue.id,
      'link_1'
    )
  })

  it('marks a duplicate through the SDK and requires write capability', async () => {
    const { client } = createClient()
    const mark = vi.spyOn(client.issues, 'markDuplicate').mockResolvedValue({
      data: {
        relation: {
          object: 'issue-relation',
          id: 'isr_dup_1',
          tenantId: 'ten_1',
          sourceIssueId: mockIssue.id,
          targetIssueId: 'iss_2',
          type: 'duplicates',
          directed: true,
          createdBy: null,
          createdAt: 1,
        },
        duplicate: {
          id: mockIssue.id,
          identifier: mockIssue.identifier,
          status: 'canceled',
          revision: 2,
        },
        canonical: { id: 'iss_2', identifier: 'CONSOLE-2' },
        statusChanged: true,
        canceledStateKey: 'canceled',
      },
      error: null,
    })
    const args = {
      issue: mockIssue.id,
      canonicalIssueRef: 'iss_2',
      expectedRevision: 1,
    }

    expect(
      (await handleIssueMarkDuplicate(client, config, args)).isError
    ).toBeFalsy()
    expect(mark).toHaveBeenCalledWith(config.organizationId, mockIssue.id, {
      canonicalIssueRef: 'iss_2',
      expectedRevision: 1,
    })
    expect(
      (
        await handleIssueMarkDuplicate(
          client,
          { ...config, scopes: ['projects:read'] },
          args
        )
      ).isError
    ).toBe(true)
    expect(mark).toHaveBeenCalledTimes(1)
  })
})
