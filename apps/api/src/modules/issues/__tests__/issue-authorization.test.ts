import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isWorkspaceMember } from '../../../platform/workspace-membership.js'
import { authorizeIssueMutation } from '../issue-authorization.js'

const membership = vi.mocked(isWorkspaceMember)
beforeEach(() => membership.mockResolvedValue(true))
describe('Issue authorization boundary', () => {
  const input = {
    organizationId: 'org_1',
    actor: { type: 'user' as const, id: 'user_1' },
    action: 'edit' as const,
  }
  it('verifies human membership in the selected workspace', async () => {
    membership.mockResolvedValue(false)
    expect((await authorizeIssueMutation(input))?.code).toBe(
      'projects/forbidden'
    )
    expect(membership).toHaveBeenCalledWith('org_1', 'user_1')
  })
  it('denies missing user and agent attribution', async () => {
    expect(
      (await authorizeIssueMutation({ ...input, actor: { type: 'user' } }))
        ?.code
    ).toBe('projects/forbidden')
    expect(
      (await authorizeIssueMutation({ ...input, actor: { type: 'agent' } }))
        ?.code
    ).toBe('projects/forbidden')
  })
  it('rejects a selected assignee outside the workspace', async () => {
    membership.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect(
      (await authorizeIssueMutation({ ...input, assigneeUserId: 'user_other' }))
        ?.code
    ).toBe('projects/invalid-issue-assignee')
    expect(membership).toHaveBeenLastCalledWith('org_1', 'user_other')
  })
  it('surfaces unavailable identity rather than permitting a mutation', async () => {
    membership.mockResolvedValue(null)
    expect((await authorizeIssueMutation(input))?.code).toBe(
      'projects/identity-unavailable'
    )
  })
  it('enforces explicit permissions and permits unassignment', async () => {
    expect(
      (await authorizeIssueMutation({ ...input, permissions: [] }))?.code
    ).toBe('projects/forbidden')
    expect(
      await authorizeIssueMutation({
        ...input,
        permissions: ['issues.edit'],
        assigneeUserId: null,
      })
    ).toBeNull()
  })
  it('retains agent and system identities without requiring human membership', async () => {
    expect(
      await authorizeIssueMutation({
        ...input,
        actor: { type: 'agent', id: 'codex' },
      })
    ).toBeNull()
    expect(
      await authorizeIssueMutation({ ...input, actor: { type: 'system' } })
    ).toBeNull()
    expect(membership).not.toHaveBeenCalled()
  })
})
