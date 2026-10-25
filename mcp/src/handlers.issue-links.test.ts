import { describe, expect, it, vi } from 'vitest'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'
import { handleIssueDependencyDelete, handleIssueRelationCreate, handleIssueRelationDelete } from './handlers.js'

describe('issue link MCP handlers', () => {
  it('creates relations through the SDK service and enforces write capability', async () => {
    const { client } = createClient()
    const create = vi.spyOn(client.issueRelations, 'create').mockResolvedValue({ data: { id: 'rel_1' } as never, error: null })
    const args = { issue: mockIssue.id, targetIssueId: 'iss_2', type: 'relates-to' }
    expect((await handleIssueRelationCreate(client, config, args)).isError).toBeFalsy()
    expect(create).toHaveBeenCalledWith(config.organizationId, mockIssue.id, {
      targetIssueId: 'iss_2', type: 'relates-to', actorUserId: config.defaultUserId,
    })
    expect((await handleIssueRelationCreate(client, { ...config, scopes: ['projects:read'] }, args)).isError).toBe(true)
    expect(create).toHaveBeenCalledTimes(1)
  })

  it('removes relations and dependencies through their SDK services', async () => {
    const { client } = createClient()
    const removed = { id: 'link_1' } as never
    const relationDelete = vi.spyOn(client.issueRelations, 'delete').mockResolvedValue({ data: removed, error: null })
    const dependencyDelete = vi.spyOn(client.issueDependencies, 'delete').mockResolvedValue({ data: removed, error: null })
    const args = { issue: mockIssue.id, id: 'link_1' }
    expect((await handleIssueRelationDelete(client, config, args)).isError).toBeFalsy()
    expect((await handleIssueDependencyDelete(client, config, args)).isError).toBeFalsy()
    expect(relationDelete).toHaveBeenCalledWith(config.organizationId, mockIssue.id, 'link_1')
    expect(dependencyDelete).toHaveBeenCalledWith(config.organizationId, mockIssue.id, 'link_1')
  })
})
