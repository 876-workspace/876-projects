import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  states: vi.fn(),
  teamExists: vi.fn(),
  create: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  versions: vi.fn(),
  issueCreate: vi.fn(),
  getDefaults: vi.fn(),
  putDefaults: vi.fn(),
}))
vi.mock('../../issues/index.js', () => ({ create: mocks.issueCreate }))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../work-structure/index.js', () => ({
  listEffectiveWorkflowStates: mocks.states,
}))
vi.mock('../templates.repository.js', () => ({
  teamExists: mocks.teamExists,
  createIssueTemplate: mocks.create,
  retrieveIssueTemplate: mocks.retrieve,
  updateIssueTemplate: mocks.update,
  listTemplateVersions: mocks.versions,
  retrieveTeamIssueTemplateDefaults: mocks.getDefaults,
  putTeamIssueTemplateDefaults: mocks.putDefaults,
  TemplateMissingError: class extends Error {},
}))

import {
  createIssueTemplate,
  createIssueFromTemplate,
  updateIssueTemplate,
  putTeamIssueTemplateDefaults,
  resolveDefaultIssueTemplateId,
} from '../issue-templates.service.js'

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant' })
  mocks.teamExists.mockResolvedValue(true)
  mocks.states.mockResolvedValue([{ key: 'todo' }])
  mocks.create.mockImplementation(async (input) => input)
  mocks.update.mockImplementation(async (_tenant, _id, input) => input)
})

describe('createIssueFromTemplate', () => {
  const tx = { marker: 'transaction' }
  let committed: Array<{ body: Record<string, unknown>; provenance: unknown }>
  beforeEach(() => {
    committed = []
    mocks.retrieve.mockResolvedValue({ teamId: 'team', currentVersion: 2 })
    mocks.versions.mockResolvedValue([
      {
        version: 1,
        definition: { schemaVersion: 1, defaults: { titlePrefix: 'Old: ' } },
      },
      {
        version: 2,
        definition: {
          schemaVersion: 1,
          defaults: {
            titlePrefix: 'Bug: ',
            priority: 'high',
            description: 'Default',
            stateKey: 'todo',
            projectId: 'project',
          },
          subIssues: [{ title: 'Investigate', defaults: { typeKey: 'task' } }],
        },
      },
    ])
    mocks.issueCreate.mockImplementation(async (_org, body, context) => {
      const row = { body, provenance: context.templateProvenance }
      if (context.transaction) {
        committed.push(row)
        return { data: { id: 'child' }, error: null }
      }
      committed.push(row)
      try {
        await context.inCreateTransaction(tx, { id: 'parent' })
        return { data: { id: 'parent' }, error: null }
      } catch (error) {
        committed = []
        throw error
      }
    })
  })

  it('applies defaults and creates children in the parent transaction with provenance', async () => {
    const result = await createIssueFromTemplate('org', 'tpl', {
      title: 'Crash',
      teamId: 'team',
    })
    expect(result.error).toBeNull()
    expect(committed).toEqual([
      {
        body: expect.objectContaining({
          title: 'Bug: Crash',
          priority: 'high',
          description: 'Default',
          status: 'todo',
          projectId: 'project',
        }),
        provenance: { templateId: 'tpl', templateVersion: 2 },
      },
      {
        body: expect.objectContaining({
          title: 'Investigate',
          typeKey: 'task',
          parentIssueId: 'parent',
          projectId: 'project',
        }),
        provenance: { templateId: 'tpl', templateVersion: 2 },
      },
    ])
    expect(mocks.issueCreate.mock.calls[1][2].transaction).toBe(tx)
  })

  it('honors explicit overrides including null', async () => {
    await createIssueFromTemplate('org', 'tpl', {
      title: 'Crash',
      teamId: 'team',
      priority: 'low',
      description: null,
    })
    expect(committed[0].body).toMatchObject({
      priority: 'low',
      description: null,
    })
  })

  it('validates required fields after defaults and explicit overrides, before any write', async () => {
    mocks.versions.mockResolvedValue([
      {
        version: 2,
        definition: {
          schemaVersion: 1,
          defaults: {
            description: 'Default',
            typeKey: 'bug',
            labelIds: ['label_1'],
          },
          requiredFields: [
            'description',
            'labelIds',
            'typeKey',
            'assigneeUserId',
          ],
        },
      },
    ])
    const result = await createIssueFromTemplate('org', 'tpl', {
      title: 'Crash',
      teamId: 'team',
      description: '   ',
      labelIds: [],
    })
    expect(result.error).toMatchObject({
      code: 'projects/issue-template-fields-required',
      httpStatus: 422,
      details: { fields: ['description', 'labelIds', 'assigneeUserId'] },
    })
    expect(mocks.issueCreate).not.toHaveBeenCalled()
    const valid = await createIssueFromTemplate('org', 'tpl', {
      title: 'Crash',
      teamId: 'team',
      assigneeUserId: 'user_1',
    })
    expect(valid.error).toBeNull()
    expect(committed[0]?.body).toMatchObject({
      description: 'Default',
      typeKey: 'bug',
      labelIds: ['label_1'],
      assigneeUserId: 'user_1',
    })
  })

  it('rolls back the parent when a child is rejected', async () => {
    const error = { code: 'invalid-child' }
    const original = mocks.issueCreate.getMockImplementation()!
    mocks.issueCreate.mockImplementation((org, body, context) =>
      context.transaction
        ? Promise.resolve({ data: null, error })
        : original(org, body, context)
    )
    expect(
      await createIssueFromTemplate('org', 'tpl', {
        title: 'Crash',
        teamId: 'team',
      })
    ).toEqual({ data: null, error })
    expect(committed).toEqual([])
  })

  it('uses the requested immutable version instead of the current definition', async () => {
    await createIssueFromTemplate(
      'org',
      'tpl',
      { title: 'Crash', teamId: 'team' },
      undefined,
      1
    )
    expect(committed).toEqual([
      {
        body: expect.objectContaining({ title: 'Old: Crash' }),
        provenance: { templateId: 'tpl', templateVersion: 1 },
      },
    ])
  })
})

describe('Issue template service', () => {
  it('rejects a child state outside the Team workflow', async () => {
    const result = await createIssueTemplate('org', {
      name: 'Bug',
      teamId: 'team',
      definition: {
        schemaVersion: 1,
        defaults: {},
        subIssues: [{ title: 'Child', defaults: { stateKey: 'other' } }],
      },
    })
    expect(result.error).not.toBeNull()
    expect(mocks.create).not.toHaveBeenCalled()
  })

  it('validates updated definitions against the existing scope', async () => {
    mocks.retrieve.mockResolvedValue({ teamId: 'team' })
    const result = await updateIssueTemplate('org', 'template', {
      definition: { schemaVersion: 1, defaults: { stateKey: 'other' } },
    })
    expect(result.error).not.toBeNull()
    expect(mocks.states).toHaveBeenCalledWith('tenant', 'team')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('rejects a Team outside the tenant before storing a template', async () => {
    mocks.teamExists.mockResolvedValue(false)
    const result = await createIssueTemplate('org', {
      name: 'Bug',
      teamId: 'missing',
      definition: { schemaVersion: 1, defaults: {} },
    })
    expect(result.error).not.toBeNull()
    expect(mocks.states).not.toHaveBeenCalled()
    expect(mocks.create).not.toHaveBeenCalled()
  })
})

describe('Team default Issue templates', () => {
  it('is opt-in: disabled or missing defaults resolve to nothing', async () => {
    mocks.getDefaults.mockResolvedValue(null)
    expect(
      await resolveDefaultIssueTemplateId('org', 'team', 'members')
    ).toBeNull()
    mocks.getDefaults.mockResolvedValue({
      enabled: false,
      memberTemplateId: 'tpl',
    })
    expect(
      await resolveDefaultIssueTemplateId('org', 'team', 'members')
    ).toBeNull()
    expect(mocks.retrieve).not.toHaveBeenCalled()
  })

  it('picks the member or non-member template and ignores deleted or foreign ones', async () => {
    mocks.getDefaults.mockResolvedValue({
      enabled: true,
      memberTemplateId: 'm',
      nonMemberTemplateId: 'n',
    })
    mocks.retrieve.mockImplementation(async (_tenant, id) => ({
      id,
      teamId: id === 'n' ? 'other' : null,
    }))
    expect(await resolveDefaultIssueTemplateId('org', 'team', 'members')).toBe(
      'm'
    )
    expect(
      await resolveDefaultIssueTemplateId('org', 'team', 'non-members')
    ).toBeNull()
    mocks.retrieve.mockResolvedValue(null)
    expect(
      await resolveDefaultIssueTemplateId('org', 'team', 'members')
    ).toBeNull()
  })

  it('rejects defaults pointing at another Team template', async () => {
    mocks.retrieve.mockResolvedValue({ teamId: 'other' })
    const result = await putTeamIssueTemplateDefaults('org', 'team', {
      enabled: true,
      memberTemplateId: 'x',
    })
    expect(result.error).not.toBeNull()
    expect(mocks.putDefaults).not.toHaveBeenCalled()
  })

  it('stores enabled defaults for tenant and Team templates', async () => {
    mocks.retrieve.mockResolvedValue({ teamId: null })
    mocks.putDefaults.mockResolvedValue({
      enabled: true,
      memberTemplateId: 'x',
      nonMemberTemplateId: null,
      updatedAt: 5n,
    })
    const result = await putTeamIssueTemplateDefaults('org', 'team', {
      enabled: true,
      memberTemplateId: 'x',
    })
    expect(result.data).toMatchObject({
      teamId: 'team',
      enabled: true,
      memberTemplateId: 'x',
      updatedAt: 5,
    })
  })
})
