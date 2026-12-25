import { beforeEach, describe, expect, it, vi } from 'vitest'
import { softwareEntityDetailSchema } from '@876/projects/contracts'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import { completeProjectAccessPrisma } from '../../../test/project-access-prisma.js'

const mocks = vi.hoisted(() => ({
  resolveTenant: vi.fn(),
  resolveProject: vi.fn(),
  prisma: {
    organizationModule: { findMany: vi.fn() },
    project: { findFirst: vi.fn(), findMany: vi.fn() },
    projectMember: { findFirst: vi.fn(), findMany: vi.fn() },
    projectTeam: { findMany: vi.fn() },
    softwareEntity: { findFirst: vi.fn() },
    softwareEntityRelation: { findMany: vi.fn() },
    softwareEntityLink: { findMany: vi.fn() },
    softwareBindingLink: { findMany: vi.fn(), deleteMany: vi.fn() },
    softwareStatement: { findMany: vi.fn() },
    softwareExample: { findMany: vi.fn() },
    lifecycleState: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    lifecycleTransition: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      deleteMany: vi.fn(),
    },
    docsPage: { findMany: vi.fn() },
    activityEvent: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma: mocks.prisma }))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: mocks.resolveTenant,
}))
vi.mock('../../projects/index.js', () => ({
  resolveProject: mocks.resolveProject,
}))
vi.mock('../../docs/index.js', () => ({
  listEntityDocs: vi.fn(async () => []),
  listPageTitles: vi.fn(async () => []),
  docsPageExists: vi.fn(async () => false),
  parseFieldsMarkdown: vi.fn(() => []),
}))

import * as repository from '../software.repository.js'
import * as service from '../software.service.js'
import { replaceLifecycle } from '../knowledge.parts.js'
import type { KnowledgeActor } from '../knowledge.actor.js'

const ORG_1 = 'org_1'
const ORG_2 = 'org_2'
const TEN_1 = 'ten_1'
const TEN_2 = 'ten_2'
const PRJ_1 = 'prj_1'
const ENT_1 = 'swent_1'
const NOW = 1_763_900_000n

const person: KnowledgeActor = {
  kind: 'person',
  userId: 'usr_owner',
  executionId: null,
  delegatedProjectId: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  completeProjectAccessPrisma(mocks.prisma, {
    organizationForTenant: (tenantId) =>
      tenantId === TEN_1 ? ORG_1 : tenantId === TEN_2 ? ORG_2 : null,
  })
  setProvidersForTest({
    identity: {
      ...providers.identity,
      loadCoreTeamPeople: async (orgId: string) =>
        orgId === ORG_1
          ? [
              {
                userId: 'usr_owner',
                membershipId: 'mem_owner',
                organizationRole: 'member',
                memberType: 'member',
                status: 'active',
                projectsAccess: true,
                permissions: ['projects.view', 'docs.maintain'],
              },
            ]
          : [],
    },
  })
  mocks.resolveTenant.mockImplementation(async (orgId: string) =>
    orgId === ORG_1
      ? { id: TEN_1, organizationId: ORG_1 }
      : orgId === ORG_2
        ? { id: TEN_2, organizationId: ORG_2 }
        : null
  )
  mocks.resolveProject.mockImplementation(
    async (tenantId: string, ref: string) =>
      tenantId === TEN_1 && ref === PRJ_1
        ? {
            id: PRJ_1,
            tenantId: TEN_1,
            key: 'INV',
            name: 'Invoice',
            visibility: 'organization',
          }
        : null
  )
  mocks.prisma.organizationModule.findMany.mockResolvedValue([
    { isEnabled: true },
  ])
  mocks.prisma.project.findFirst.mockImplementation(
    async (args: { where: { tenantId: string; id: string } }) =>
      args.where.tenantId === TEN_1 && args.where.id === PRJ_1
        ? { id: PRJ_1, tenantId: TEN_1, visibility: 'organization' }
        : null
  )
  mocks.prisma.project.findMany.mockResolvedValue([])
  mocks.prisma.projectMember.findFirst.mockResolvedValue(null)
  mocks.prisma.projectMember.findMany.mockResolvedValue([])
  mocks.prisma.projectTeam.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntityRelation.findMany.mockResolvedValue([])
  mocks.prisma.softwareEntityLink.findMany.mockResolvedValue([])
  mocks.prisma.softwareStatement.findMany.mockResolvedValue([])
  mocks.prisma.softwareExample.findMany.mockResolvedValue([])
  mocks.prisma.lifecycleTransition.findMany.mockResolvedValue([])
  mocks.prisma.lifecycleState.findMany.mockResolvedValue([])
  mocks.prisma.$transaction.mockImplementation(
    async (fn: (tx: typeof mocks.prisma) => Promise<unknown>) =>
      fn(mocks.prisma)
  )
})

describe('review-01-03-2 Should fix 3: listBindings and entity detail include statement, example, and transition bindings', () => {
  it('includes entity, statement, example, and transition bindings in listBindings and module detail so stale ones can be found and reviewed', async () => {
    mocks.prisma.softwareStatement.findMany.mockResolvedValue([
      { id: 'swst_1' },
    ])
    mocks.prisma.softwareExample.findMany.mockResolvedValue([{ id: 'swex_1' }])
    mocks.prisma.lifecycleTransition.findMany.mockResolvedValue([
      { id: 'swtr_1' },
    ])

    const makeLink = (
      id: string,
      ownerType: 'software-entity' | 'statement' | 'example' | 'transition',
      ownerId: string,
      locator: string,
      freshness: 'current' | 'possibly-stale'
    ) => ({
      id,
      tenantId: TEN_1,
      projectId: PRJ_1,
      ownerType,
      ownerId,
      bindingId: `bnd_${id}`,
      role: 'implements',
      label: null,
      rangeStart: null,
      rangeEnd: null,
      evidenceSource: 'agent-inference',
      confidence: 'high',
      verificationState: 'observed',
      observedRevision: 'abc123',
      observedContentHash: null,
      verifiedAt: null,
      verifiedByKind: null,
      verifiedByUserId: null,
      verifiedByExecutionId: null,
      freshness,
      freshnessReason: freshness === 'possibly-stale' ? 'path-changed' : null,
      freshnessRunId: null,
      suggestedNewLocator: null,
      position: 0,
      createdAt: NOW,
      updatedAt: NOW,
      binding: {
        id: `bnd_${id}`,
        tenantId: TEN_1,
        repositoryId: null,
        kind: 'path',
        locator,
        symbolName: null,
        symbolKind: null,
        language: 'typescript',
        identityKey: `k_${id}`,
        createdAt: NOW,
        repository: null,
      },
    })

    const allLinks = [
      makeLink(
        'lnk_ent',
        'software-entity',
        ENT_1,
        'src/invoices/index.ts',
        'current'
      ),
      makeLink(
        'lnk_stmt',
        'statement',
        'swst_1',
        'src/invoices/late-fees.ts',
        'possibly-stale'
      ),
      makeLink(
        'lnk_ex',
        'example',
        'swex_1',
        'src/invoices/late-fees.test.ts',
        'possibly-stale'
      ),
      makeLink(
        'lnk_tr',
        'transition',
        'swtr_1',
        'src/invoices/issue.ts',
        'possibly-stale'
      ),
    ]
    mocks.prisma.softwareBindingLink.findMany.mockResolvedValue(allLinks)

    const listed = await repository.listBindings(TEN_1, PRJ_1, ENT_1)
    expect(listed).toHaveLength(4)
    expect(mocks.prisma.lifecycleTransition.findMany).toHaveBeenCalledWith({
      where: { tenantId: TEN_1, projectId: PRJ_1, entityId: { in: [ENT_1] } },
      select: { id: true },
    })
    expect(mocks.prisma.softwareBindingLink.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: TEN_1,
          projectId: PRJ_1,
          OR: [
            { ownerType: 'software-entity', ownerId: { in: [ENT_1] } },
            { ownerType: 'statement', ownerId: { in: ['swst_1'] } },
            { ownerType: 'example', ownerId: { in: ['swex_1'] } },
            { ownerType: 'transition', ownerId: { in: ['swtr_1'] } },
          ],
        }),
      })
    )

    // Module detail surfaces all 4 bindings with link id, ownerType, ownerId, and freshness.
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
      id: ENT_1,
      tenantId: TEN_1,
      projectId: PRJ_1,
      key: 'invoices',
      slug: 'invoices',
      name: 'Invoices',
      aliases: [],
      kind: 'module',
      profile: 'business-rule',
      summary: 'Invoice rules.',
      lifecycle: 'active',
      docDepth: 'stub',
      reviewState: 'accepted',
      origin: 'manual',
      evidenceSource: 'human',
      confidence: 'high',
      verificationState: 'confirmed',
      parentEntityId: null,
      docPageId: null,
      attributes: null,
      clientVisible: false,
      revision: 1,
      archivedAt: null,
      createdAt: NOW,
      updatedAt: NOW,
    })

    const detailResult = await service.detail(ORG_1, PRJ_1, ENT_1)
    expect(detailResult.error).toBeNull()
    const parsed = softwareEntityDetailSchema.parse(detailResult.data)
    expect(
      parsed.bindings.map((b) => ({
        id: b.id,
        ownerType: b.ownerType,
        ownerId: b.ownerId,
        freshness: b.freshness,
      }))
    ).toEqual([
      {
        id: 'lnk_ent',
        ownerType: 'software-entity',
        ownerId: ENT_1,
        freshness: 'current',
      },
      {
        id: 'lnk_stmt',
        ownerType: 'statement',
        ownerId: 'swst_1',
        freshness: 'possibly-stale',
      },
      {
        id: 'lnk_ex',
        ownerType: 'example',
        ownerId: 'swex_1',
        freshness: 'possibly-stale',
      },
      {
        id: 'lnk_tr',
        ownerType: 'transition',
        ownerId: 'swtr_1',
        freshness: 'possibly-stale',
      },
    ])

    // Second organization cannot read the entity detail.
    const otherOrg = await service.detail(ORG_2, PRJ_1, ENT_1)
    expect(otherOrg.data).toBeNull()
    expect(otherOrg.error?.code).toBe('projects/project-not-found')
  })
})

describe('review-01-03-2 Nit 4: replaceLifecycle uses JSON.stringify for transition keys', () => {
  beforeEach(() => {
    mocks.prisma.softwareEntity.findFirst.mockResolvedValue({
      id: ENT_1,
      key: 'invoice-lifecycle',
      name: 'Invoice lifecycle',
      kind: 'lifecycle',
    })
  })

  it('distinguishes transitions whose pipe-joined strings would collide and preserves existing transitions on edit', async () => {
    const existingStates = [
      {
        id: 'st_a',
        key: 'a',
        label: 'A',
        meaning: 'A',
        terminal: false,
        derived: false,
        position: 0,
        updatedAt: NOW,
      },
      {
        id: 'st_b',
        key: 'b',
        label: 'B',
        meaning: 'B',
        terminal: false,
        derived: false,
        position: 1,
        updatedAt: NOW,
      },
      {
        id: 'st_bc',
        key: 'b|c',
        label: 'B|C',
        meaning: 'B|C',
        terminal: true,
        derived: false,
        position: 2,
        updatedAt: NOW,
      },
    ]
    const existingTransitions = [
      {
        id: 'tr_1',
        fromStateId: 'st_a',
        toStateId: 'st_b',
        trigger: 'c|d',
        guard: null,
        permission: null,
        effects: [],
        allowed: true,
        updatedAt: NOW,
      },
      {
        id: 'tr_2',
        fromStateId: 'st_a',
        toStateId: 'st_bc',
        trigger: 'd',
        guard: null,
        permission: null,
        effects: [],
        allowed: true,
        updatedAt: NOW,
      },
    ]
    mocks.prisma.lifecycleState.findMany.mockResolvedValue(existingStates)
    mocks.prisma.lifecycleTransition.findMany.mockResolvedValue(
      existingTransitions
    )

    const res = await replaceLifecycle(person, ORG_1, PRJ_1, {
      entity: 'invoice-lifecycle',
      states: [
        { key: 'a', label: 'A', meaning: 'A' },
        { key: 'b', label: 'B', meaning: 'B' },
        { key: 'b|c', label: 'B|C', meaning: 'B|C', terminal: true },
      ],
      transitions: [
        { from: 'a', to: 'b', trigger: 'c|d' },
        { from: 'a', to: 'b|c', trigger: 'd' },
      ],
    })

    expect(res.error).toBeNull()
    expect(res.data?.transitions).toHaveLength(2)
    expect(mocks.prisma.lifecycleTransition.deleteMany).not.toHaveBeenCalled()
    expect(mocks.prisma.softwareBindingLink.deleteMany).not.toHaveBeenCalled()
    expect(mocks.prisma.lifecycleTransition.update).toHaveBeenCalledTimes(2)
  })

  it('still rejects genuine duplicate transitions containing pipe characters and isolates second organization', async () => {
    const duplicate = await replaceLifecycle(person, ORG_1, PRJ_1, {
      entity: 'invoice-lifecycle',
      states: [
        { key: 'a', label: 'A', meaning: 'A' },
        { key: 'b', label: 'B', meaning: 'B' },
      ],
      transitions: [
        { from: 'a', to: 'b', trigger: 'x|y' },
        { from: 'a', to: 'b', trigger: 'x|y', guard: 'second' },
      ],
    })
    expect(duplicate.error?.code).toBe('projects/invalid-request')

    const otherOrg = await replaceLifecycle(person, ORG_2, PRJ_1, {
      entity: 'invoice-lifecycle',
      states: [{ key: 'a', label: 'A', meaning: 'A' }],
      transitions: [],
    })
    expect(otherOrg.error?.code).toBe('projects/project-not-found')
  })
})
