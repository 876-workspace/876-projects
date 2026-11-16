import { describe, expect, it, vi } from 'vitest'
import { handleIssueCreate, handleIssueUpdate } from './handlers.js'
import { config, createClient, mockIssue } from './handlers.test-fixtures.js'

describe('Issue templates', () => {
  it('forwards templateId on issue.create', async () => {
    const { client } = createClient()
    const create = vi
      .spyOn(client.issues, 'create')
      .mockResolvedValue({ data: mockIssue, error: null })
    await handleIssueCreate(client, config, {
      title: 'Crash',
      templateId: 'tpl_1',
    })
    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({ title: 'Crash', templateId: 'tpl_1' })
    )
  })
})

describe('parent Issue identifiers', () => {
  it('resolves a parent identifier before creating a child', async () => {
    const { client } = createClient()
    const retrieve = vi
      .spyOn(client.issues, 'retrieve')
      .mockResolvedValue({ data: mockIssue, error: null })
    const create = vi
      .spyOn(client.issues, 'create')
      .mockResolvedValue({ data: mockIssue, error: null })
    await handleIssueCreate(client, config, {
      title: 'Child',
      parentIssue: 'PROJ-489',
    })
    expect(retrieve).toHaveBeenCalledWith(config.organizationId, 'PROJ-489')
    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({ parentIssueId: mockIssue.id })
    )
  })
  it('does not create work when the requested parent cannot be resolved', async () => {
    const { client } = createClient()
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'Missing parent.' },
    })
    const create = vi.spyOn(client.issues, 'create')
    const result = await handleIssueCreate(client, config, {
      title: 'Child',
      parentIssue: 'PROJ-99999',
    })
    expect(result.isError).toBe(true)
    expect(create).not.toHaveBeenCalled()
  })
  it('uses known database IDs without a lookup when updating hierarchy', async () => {
    const { client } = createClient()
    const retrieve = vi.spyOn(client.issues, 'retrieve')
    const update = vi
      .spyOn(client.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    await handleIssueUpdate(client, config, {
      issue: mockIssue.id,
      parentIssue: 'iss_parent',
    })
    expect(retrieve).not.toHaveBeenCalled()
    expect(update).toHaveBeenCalledWith(
      config.organizationId,
      mockIssue.id,
      expect.objectContaining({ parentIssueId: 'iss_parent' })
    )
  })
  it('clears the parent through the issue service', async () => {
    const { client } = createClient()
    const update = vi
      .spyOn(client.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })
    await handleIssueUpdate(client, config, {
      issue: mockIssue.id,
      parentIssue: null,
    })
    expect(update).toHaveBeenCalledWith(
      config.organizationId,
      mockIssue.id,
      expect.objectContaining({ parentIssueId: null })
    )
  })
})
