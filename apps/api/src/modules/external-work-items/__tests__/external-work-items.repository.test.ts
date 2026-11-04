import { beforeEach, describe, expect, it, vi } from 'vitest'
const db = vi.hoisted(() => ({
  links: {
    findUnique: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  publication: {
    upsert: vi.fn(),
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  receipt: {
    upsert: vi.fn(),
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
  },
  installation: {
    upsert: vi.fn(),
    createMany: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findFirst: vi.fn(),
  },
  config: {
    findFirst: vi.fn(),
    upsert: vi.fn(),
  },
  events: { create: vi.fn() },
  activityEvents: { create: vi.fn() },
  transaction: vi.fn(),
}))
vi.mock('../../../db/index.js', () => ({
  prisma: {
    externalWorkItemLink: db.links,
    externalPublication: db.publication,
    gitHubWebhookReceipt: db.receipt,
    gitHubWorkspaceInstallation: db.installation,
    gitHubProjectConfig: db.config,
    activityEvent: db.activityEvents,
    $transaction: db.transaction,
  },
}))
import * as repository from '../external-work-items.repository.js'
const remote = {
  provider: 'github' as const,
  externalId: '900',
  number: 42,
  nodeId: 'node900',
  repositoryId: '88',
  repository: 'org/repo',
  title: 'Add exports',
  body: 'Formal',
  state: 'open' as const,
  type: 'Feature',
  typeId: 't1',
  url: 'https://github.com/org/repo/issues/42',
  updatedAt: 1700000000,
  labels: [],
}
const row = {
  id: 'extwi_1',
  tenantId: 'tenant1',
  workItemId: 'iss1',
  repositoryId: 'repo1',
  externalId: '900',
  titleSnapshot: remote.title,
  externalState: 'open',
  externalType: 'Feature',
  externalUpdatedAt: 1700000000n,
  availability: 'available',
}
beforeEach(() => {
  vi.resetAllMocks()
  db.transaction.mockImplementation((operation) =>
    operation({
      $queryRaw: vi.fn().mockResolvedValue([]),
      externalWorkItemLink: db.links,
      externalPublication: db.publication,
      gitHubProjectConfig: db.config,
      issueEvent: db.events,
      activityEvent: db.activityEvents,
    })
  )
  db.links.create.mockResolvedValue(row)
  db.links.findFirst.mockResolvedValue(row)
  db.links.update.mockResolvedValue(row)
  db.links.findUnique.mockResolvedValue(null)
})
describe('external relationship atomicity and tenant isolation', () => {
  it('persists link, reservation and actor activity in one transaction', async () => {
    await repository.attach({
      tenantId: 'tenant1',
      workItemId: 'iss1',
      repositoryId: 'repo1',
      remote,
      origin: 'published-by-projects',
      publicationId: 'pub1',
      actorUserId: 'actor1',
    })
    expect(db.transaction).toHaveBeenCalledTimes(1)
    expect(db.links.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant1',
        workItemId: 'iss1',
        externalId: '900',
        externalNodeId: 'node900',
        externalNumber: 42,
      }),
    })
    expect(db.events.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorUserId: 'actor1',
        type: 'github-issue-published',
      }),
    })
    expect(db.publication.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'pub1', tenantId: 'tenant1' } })
    )
  })
  it('never silently reassigns an external issue to another internal work item', async () => {
    db.links.findUnique.mockResolvedValue({ ...row, workItemId: 'iss-other' })
    const result = await repository.attach({
      tenantId: 'tenant1',
      workItemId: 'iss1',
      repositoryId: 'repo1',
      remote,
      origin: 'linked-existing',
    })
    expect(result).toMatchObject({
      code: 'projects/github-external-issue-already-linked',
    })
    expect(db.links.create).not.toHaveBeenCalled()
  })
  it('returns an exact local duplicate without activity noise', async () => {
    db.links.findUnique.mockResolvedValue(row)
    expect(
      await repository.attach({
        tenantId: 'tenant1',
        workItemId: 'iss1',
        repositoryId: 'repo1',
        remote,
        origin: 'linked-existing',
      })
    ).toEqual(row)
    expect(db.events.create).not.toHaveBeenCalled()
  })
  it('atomically claims only reserved publication attempts and freezes reviewed document', async () => {
    const document = {
      type: 'feature' as const,
      securitySensitive: false,
      title: 'Add exports',
      summary: 'Export.',
      requirements: [],
      scope: [],
      outOfScope: [],
      acceptanceCriteria: [],
    }
    db.publication.updateMany.mockResolvedValue({ count: 0 })
    expect(await repository.claim('pub1', 'tenant1', document)).toBe(false)
    expect(db.publication.updateMany).toHaveBeenCalledWith({
      where: { id: 'pub1', tenantId: 'tenant1', status: 'reserved' },
      data: expect.objectContaining({
        status: 'attempting',
        formalDocument: document,
      }),
    })
  })
  it('retains unchanged refresh without new activity and never writes internal status', async () => {
    await repository.updateSnapshot('tenant1', 'iss1', 'extwi_1', remote)
    expect(db.links.update).toHaveBeenCalled()
    expect(db.events.create).not.toHaveBeenCalled()
  })
  it('records remote closure while updating only the external snapshot', async () => {
    await repository.updateSnapshot('tenant1', 'iss1', 'extwi_1', {
      ...remote,
      state: 'closed',
    })
    expect(db.events.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: 'github-issue-closed-remotely' }),
    })
    expect(db.links.update).toHaveBeenCalledWith({
      where: { id: 'extwi_1', tenantId: 'tenant1', workItemId: 'iss1' },
      data: expect.objectContaining({ externalState: 'closed' }),
    })
  })
  it('rejects changed remote identity and keeps historical mapping', async () => {
    const result = await repository.updateSnapshot(
      'tenant1',
      'iss1',
      'extwi_1',
      {
        ...remote,
        externalId: '901',
      }
    )
    expect(result).toMatchObject({
      code: 'projects/github-publication-conflict',
    })
    expect(db.links.update).not.toHaveBeenCalled()
  })
  it('unlinks locally with actor and keeps publication retry identity', async () => {
    await repository.unlink('tenant1', 'iss1', 'extwi_1', 'actor1')
    expect(db.links.delete).toHaveBeenCalledWith({
      where: { id: 'extwi_1', tenantId: 'tenant1', workItemId: 'iss1' },
    })
    expect(db.publication.update).not.toHaveBeenCalled()
    expect(db.events.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'github-issue-unlinked',
        actorUserId: 'actor1',
      }),
    })
  })
  it('prevents installation identity from crossing tenants', async () => {
    db.installation.findUniqueOrThrow.mockResolvedValue({ tenantId: 'other' })
    const result = await repository.registerInstallation('tenant1', '7', {
      accountId: '99',
      accountLogin: 'org',
    })
    expect(result).toMatchObject({
      code: 'projects/github-repository-unauthorized',
    })
    expect(db.installation.createMany.mock.calls[0][0].skipDuplicates).toBe(
      true
    )
  })
  it('audits changes to allowMergeFromProjects and requireVerificationForMerge and records the actor', async () => {
    db.config.findFirst.mockResolvedValueOnce({
      tenantId: 'tenant1',
      projectId: 'prj1',
      allowMergeFromProjects: false,
      requireVerificationForMerge: false,
    })
    db.config.upsert.mockResolvedValueOnce({
      tenantId: 'tenant1',
      projectId: 'prj1',
      publicationPolicy: 'suggest',
      primaryRepositoryId: 'repo1',
      typeMappings: {},
      labelMappings: {},
      allowMergeFromProjects: true,
      requireVerificationForMerge: true,
    })

    await repository.saveConfig(
      'tenant1',
      'prj1',
      {
        publicationPolicy: 'suggest',
        primaryRepositoryId: 'repo1',
        typeMappings: {},
        labelMappings: {},
        allowMergeFromProjects: true,
        requireVerificationForMerge: true,
      },
      'usr_admin'
    )

    expect(db.activityEvents.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant1',
        actorType: 'user',
        actorId: 'usr_admin',
        entityType: 'project',
        entityId: 'prj1',
        eventType: 'project.github_merge_settings_changed',
        metadata: {
          projectId: 'prj1',
          allowMergeFromProjects: true,
          previousAllowMergeFromProjects: false,
          requireVerificationForMerge: true,
          previousRequireVerificationForMerge: false,
        },
      }),
    })
  })
})
