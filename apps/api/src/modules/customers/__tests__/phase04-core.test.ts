import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'

import {
  buildCustomerAppFileCaller,
  completeCustomerUploadSession,
  createCustomerFileReadUrl,
  createCustomerResourceLink,
  createCustomerUploadSession,
  CUSTOMER_UPLOAD_ROUTES,
  getCustomerUploadRoutePolicy,
  hashAgreementSubject,
  hashDeliverableSubject,
  isAppArbitratedUploadRoute,
  listCustomerResourceLinks,
  PROJECTS_CUSTOMERS_SOURCE_APP_ID,
  resolveDocsPage,
  resolveGoal,
  resolveGoalsMap,
  resolveRelease,
  resolveReleaseIssues,
  resolveReleasesMap,
  retrieveCustomerStorageFile,
  selectCustomerDocumentUploadRoute,
  selectCustomerUploadRoute,
  sha256BytesHex,
  validateCustomerFileReadCaller,
  type CustomersStorage,
} from '../extension.js'
import { getError } from '../kernel/errors.js'
import { ENTITY_PREFIXES, generateId } from '../kernel/ids.js'
import type { PrismaClient } from '../../../db/generated/prisma/client.js'

describe('Phase 04 kernel additions', () => {
  it('registers Phase 04 ID prefixes and generates valid prefixed IDs', () => {
    expect(ENTITY_PREFIXES.agreement).toBe('agr_')
    expect(ENTITY_PREFIXES.deliverable).toBe('dlv_')
    expect(ENTITY_PREFIXES.documentRegisterEntry).toBe('dre_')

    expect(generateId('agreement').startsWith('agr_')).toBe(true)
    expect(generateId('deliverable').startsWith('dlv_')).toBe(true)
    expect(generateId('documentRegisterEntry').startsWith('dre_')).toBe(true)
  })

  it('registers Phase 04 domain errors with expected HTTP statuses', () => {
    const cases: Array<[Parameters<typeof getError>[0], number]> = [
      ['projects/customers-agreement-not-found', 404],
      ['projects/customers-agreement-immutable', 409],
      ['projects/customers-agreement-invalid-transition', 422],
      ['projects/customers-agreement-parent-not-found', 404],
      ['projects/customers-agreement-executed-file-required', 422],
      ['projects/customers-deliverable-not-found', 404],
      ['projects/customers-deliverable-invalid-transition', 422],
      ['projects/customers-deliverable-goal-mismatch', 422],
      ['projects/customers-deliverable-release-mismatch', 422],
      ['projects/customers-deliverable-approval-required', 422],
      ['projects/customers-document-entry-not-found', 404],
      ['projects/customers-document-entry-invalid-reference', 422],
      ['projects/customers-document-audience-forbidden', 403],
      ['projects/customers-storage-unavailable', 502],
      ['projects/customers-documents-unavailable', 502],
    ]

    for (const [code, expectedStatus] of cases) {
      const error = getError(code)
      expect(error.code).toBe(code)
      expect(error.httpStatus).toBe(expectedStatus)
    }
  })

  it('hashes raw bytes deterministically with sha256BytesHex', () => {
    const sample = new Uint8Array([0xff, 0x00, 0xfe, 0x41, 0x42, 0x43])
    const expected = createHash('sha256').update(sample).digest('hex')
    expect(sha256BytesHex(sample)).toBe(expected)
    expect(sha256BytesHex(sample)).toHaveLength(64)
  })

  it('computes deterministic agreement subject hashes across timestamp types', () => {
    const h1 = hashAgreementSubject({
      id: 'agr_1',
      number: 1,
      billingCustomerId: 'cus_1',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'msa',
      title: 'Master Services Agreement',
      effectiveAt: 1700000000n,
      expiresAt: 1731536000n,
      draftDocId: 'doc_1',
      executedFileId: null,
      executedHash: null,
    })

    const h2 = hashAgreementSubject({
      id: 'agr_1',
      number: 1,
      billingCustomerId: 'cus_1',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'msa',
      title: 'Master Services Agreement',
      effectiveAt: 1700000000,
      expiresAt: '1731536000',
      draftDocId: 'doc_1',
      executedFileId: null,
      executedHash: null,
    })

    const hChanged = hashAgreementSubject({
      id: 'agr_1',
      number: 1,
      billingCustomerId: 'cus_1',
      engagementId: 'eng_1',
      parentAgreementId: null,
      type: 'msa',
      title: 'Updated MSA',
      effectiveAt: 1700000000n,
      expiresAt: 1731536000n,
      draftDocId: 'doc_1',
      executedFileId: null,
      executedHash: null,
    })

    expect(h1).toBe(h2)
    expect(h1).not.toBe(hChanged)
  })

  it('computes deterministic deliverable hashes invariant to issue identifier ordering/duplicates', () => {
    const h1 = hashDeliverableSubject({
      id: 'dlv_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'gol_1',
      releaseId: 'rel_1',
      name: 'Phase 1 Release',
      description: 'Portal milestone',
      targetAt: 1700500000n,
      previewUrl: 'https://preview.example.com/1',
      releaseIssueIdentifiers: ['PRJ-20', 'PRJ-10', 'PRJ-10'],
    })

    const h2 = hashDeliverableSubject({
      id: 'dlv_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'gol_1',
      releaseId: 'rel_1',
      name: 'Phase 1 Release',
      description: 'Portal milestone',
      targetAt: 1700500000,
      previewUrl: 'https://preview.example.com/1',
      releaseIssueIdentifiers: ['PRJ-10', 'PRJ-20'],
    })

    const hChangedRelease = hashDeliverableSubject({
      id: 'dlv_1',
      engagementId: 'eng_1',
      projectId: 'prj_1',
      goalId: 'gol_1',
      releaseId: 'rel_1',
      name: 'Phase 1 Release',
      description: 'Portal milestone',
      targetAt: 1700500000n,
      previewUrl: 'https://preview.example.com/1',
      releaseIssueIdentifiers: ['PRJ-10', 'PRJ-21'],
    })

    expect(h1).toBe(h2)
    expect(h1).not.toBe(hChangedRelease)
  })
})

describe('Phase 04 host-reads helpers', () => {
  type GoalRecord = {
    id: string
    tenantId: string
    projectId: string
    key: string
    name: string
    summary: string | null
    description: string | null
    status: string
    ownerUserId: string | null
    startDate: bigint | null
    targetDate: bigint | null
    completedAt: bigint | null
    position: number
    clientVisible: boolean
    deletedAt: bigint | null
  }

  type ReleaseRecord = {
    id: string
    tenantId: string
    projectId: string
    name: string
    description: string | null
    status: string
    startDate: bigint | null
    releaseDate: bigint | null
    releasedAt: bigint | null
  }

  type DocsPageRecord = {
    id: string
    tenantId: string
    projectId: string
    key: string
    title: string
    summary: string | null
    entityId: string | null
    mode: string
    audience: string
    visibility: string
    lifecycle: string
    parentPageId: string | null
    navigationOrder: number | null
    publishedRevisionId: string | null
  }

  type IssueRecord = {
    id: string
    tenantId: string
    projectId: string | null
    number: number
    identifier: string
    title: string
    description: string | null
    summary: string | null
    status: string
    typeKey: string
    workItemTypeId: string | null
    goalId: string | null
    releaseId: string | null
    archivedAt: bigint | null
    deletedAt: bigint | null
    createdAt: bigint
  }

  const goals: GoalRecord[] = [
    {
      id: 'gol_1',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      key: 'G1',
      name: 'Beta launch',
      summary: null,
      description: null,
      status: 'open',
      ownerUserId: null,
      startDate: null,
      targetDate: 1700500000n,
      completedAt: null,
      position: 0,
      clientVisible: true,
      deletedAt: null,
    },
    {
      id: 'gol_deleted',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      key: 'G2',
      name: 'Soft deleted goal',
      summary: null,
      description: null,
      status: 'open',
      ownerUserId: null,
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 1,
      clientVisible: false,
      deletedAt: 1700000005n,
    },
    {
      id: 'gol_other',
      tenantId: 'ten_b',
      projectId: 'prj_2',
      key: 'G1',
      name: 'Other tenant goal',
      summary: null,
      description: null,
      status: 'open',
      ownerUserId: null,
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 0,
      clientVisible: false,
      deletedAt: null,
    },
  ]

  const releases: ReleaseRecord[] = [
    {
      id: 'rel_1',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      name: 'v1.0.0',
      description: 'GA release',
      status: 'in_progress',
      startDate: null,
      releaseDate: 1700600000n,
      releasedAt: null,
    },
    {
      id: 'rel_other',
      tenantId: 'ten_b',
      projectId: 'prj_2',
      name: 'v2.0.0',
      description: null,
      status: 'planned',
      startDate: null,
      releaseDate: null,
      releasedAt: null,
    },
  ]

  const docsPages: DocsPageRecord[] = [
    {
      id: 'doc_1',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      key: 'msa-draft',
      title: 'MSA Draft',
      summary: null,
      entityId: null,
      mode: 'authored',
      audience: 'internal',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: 1,
      publishedRevisionId: 'rev_1',
    },
  ]

  const issues: IssueRecord[] = [
    {
      id: 'iss_2',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      number: 2,
      identifier: 'PRJ-2',
      title: 'Second issue',
      description: null,
      summary: null,
      status: 'done',
      typeKey: 'task',
      workItemTypeId: null,
      goalId: 'gol_1',
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: null,
      createdAt: 20n,
    },
    {
      id: 'iss_1',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      number: 1,
      identifier: 'PRJ-1',
      title: 'First issue',
      description: null,
      summary: null,
      status: 'done',
      typeKey: 'feature',
      workItemTypeId: null,
      goalId: 'gol_1',
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: null,
      createdAt: 10n,
    },
    {
      id: 'iss_deleted',
      tenantId: 'ten_a',
      projectId: 'prj_1',
      number: 3,
      identifier: 'PRJ-3',
      title: 'Deleted issue',
      description: null,
      summary: null,
      status: 'done',
      typeKey: 'task',
      workItemTypeId: null,
      goalId: 'gol_1',
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: 99n,
      createdAt: 30n,
    },
    {
      id: 'iss_other_tenant',
      tenantId: 'ten_b',
      projectId: 'prj_2',
      number: 1,
      identifier: 'OTH-1',
      title: 'Other tenant issue',
      description: null,
      summary: null,
      status: 'todo',
      typeKey: 'task',
      workItemTypeId: null,
      goalId: null,
      releaseId: 'rel_1',
      archivedAt: null,
      deletedAt: null,
      createdAt: 5n,
    },
  ]

  const fakePrisma = {
    goal: {
      async findFirst(args: { where: { id: string; tenantId: string; deletedAt: null } }) {
        return (
          goals.find(
            (row) =>
              row.id === args.where.id &&
              row.tenantId === args.where.tenantId &&
              row.deletedAt === args.where.deletedAt
          ) ?? null
        )
      },
      async findMany(args: {
        where: { tenantId: string; id: { in: string[] }; deletedAt: null }
      }) {
        return goals.filter(
          (row) =>
            row.tenantId === args.where.tenantId &&
            args.where.id.in.includes(row.id) &&
            row.deletedAt === args.where.deletedAt
        )
      },
    },
    release: {
      async findFirst(args: { where: { id: string; tenantId: string } }) {
        return (
          releases.find(
            (row) =>
              row.id === args.where.id && row.tenantId === args.where.tenantId
          ) ?? null
        )
      },
      async findMany(args: { where: { tenantId: string; id: { in: string[] } } }) {
        return releases.filter(
          (row) =>
            row.tenantId === args.where.tenantId &&
            args.where.id.in.includes(row.id)
        )
      },
    },
    issue: {
      async findMany(args: {
        where: { tenantId: string; releaseId: string; deletedAt: null }
      }) {
        return issues
          .filter(
            (row) =>
              row.tenantId === args.where.tenantId &&
              row.releaseId === args.where.releaseId &&
              row.deletedAt === args.where.deletedAt
          )
          .sort((a, b) => a.number - b.number)
      },
    },
    docsPage: {
      async findFirst(args: { where: { id: string; tenantId: string } }) {
        return (
          docsPages.find(
            (row) =>
              row.id === args.where.id && row.tenantId === args.where.tenantId
          ) ?? null
        )
      },
    },
  } as unknown as Pick<PrismaClient, 'goal' | 'release' | 'issue' | 'docsPage'>

  it('resolves tenant-scoped goals and skips deleted or cross-tenant records', async () => {
    const active = await resolveGoal('ten_a', 'gol_1', fakePrisma)
    expect(active?.name).toBe('Beta launch')
    expect(await resolveGoal('ten_a', 'gol_deleted', fakePrisma)).toBeNull()
    expect(await resolveGoal('ten_a', 'gol_other', fakePrisma)).toBeNull()

    const map = await resolveGoalsMap(
      'ten_a',
      ['gol_1', 'gol_deleted', 'gol_other', 'gol_1'],
      fakePrisma
    )
    expect([...map.keys()]).toEqual(['gol_1'])

    const emptyMap = await resolveGoalsMap('ten_a', [], fakePrisma)
    expect(emptyMap.size).toBe(0)
  })

  it('resolves tenant-scoped releases and ordered non-deleted release issues for D14', async () => {
    const rel = await resolveRelease('ten_a', 'rel_1', fakePrisma)
    expect(rel?.name).toBe('v1.0.0')
    expect(await resolveRelease('ten_a', 'rel_other', fakePrisma)).toBeNull()

    const relMap = await resolveReleasesMap(
      'ten_a',
      ['rel_1', 'rel_other'],
      fakePrisma
    )
    expect([...relMap.keys()]).toEqual(['rel_1'])

    const releaseIssues = await resolveReleaseIssues('ten_a', 'rel_1', fakePrisma)
    expect(releaseIssues.map((row) => row.identifier)).toEqual([
      'PRJ-1',
      'PRJ-2',
    ])
    expect(releaseIssues[0]?.goalId).toBe('gol_1')
    expect(releaseIssues[0]?.releaseId).toBe('rel_1')
  })

  it('resolves tenant-scoped docs pages', async () => {
    const doc = await resolveDocsPage('ten_a', 'doc_1', fakePrisma)
    expect(doc?.title).toBe('MSA Draft')
    expect(await resolveDocsPage('ten_b', 'doc_1', fakePrisma)).toBeNull()
  })
})

describe('Phase 04 Storage port and audience enforcement', () => {
  it('maps audiences and purposes to the canonical upload routes', () => {
    expect(CUSTOMER_UPLOAD_ROUTES).toEqual({
      agreement: 'projects.customerAgreement',
      clientDocument: 'projects.customerClientDocument',
      internalDocument: 'projects.customerInternalDocument',
      restrictedDocument: 'projects.customerRestrictedDocument',
      evidence: 'projects.customerEvidence',
      proposalPdf: 'projects.customerProposalPdf',
    })

    expect(selectCustomerDocumentUploadRoute('client')).toBe(
      'projects.customerClientDocument'
    )
    expect(selectCustomerDocumentUploadRoute('internal')).toBe(
      'projects.customerInternalDocument'
    )
    expect(selectCustomerDocumentUploadRoute('restricted')).toBe(
      'projects.customerRestrictedDocument'
    )

    expect(selectCustomerUploadRoute('agreement')).toBe(
      'projects.customerAgreement'
    )
    expect(selectCustomerUploadRoute('evidence')).toBe(
      'projects.customerEvidence'
    )
    expect(selectCustomerUploadRoute('proposal_pdf')).toBe(
      'projects.customerProposalPdf'
    )

    expect(isAppArbitratedUploadRoute('projects.customerClientDocument')).toBe(
      true
    )
    expect(isAppArbitratedUploadRoute('projects.customerInternalDocument')).toBe(
      false
    )
    expect(
      getCustomerUploadRoutePolicy('projects.customerAgreement').retentionDays
    ).toBe(2555)
  })

  it('blocks organization-only signed URL calls on client-audience and app-arbitrated files', async () => {
    let readUrlCalls = 0
    let lastCallerSeen: unknown = null

    const mockStorage: CustomersStorage = {
      uploads: {
        async create() {
          return {
            data: {
              id: 'upl_1',
              object: 'upload_session',
              file_id: 'fil_1',
              upload_url: 'https://upload.example.com/put',
              expires_at: 1700001000,
              method: 'PUT',
              upload_body: 'raw',
              headers: { 'Content-Type': 'application/pdf', 'Content-Length': '1024' },
            },
            error: null,
          }
        },
        async complete() {
          return {
            data: {
              id: 'fil_1',
              status: 'ready',
              owner_type: 'organization',
              owner_id: 'org_1',
              original_name: 'client-brief.pdf',
              content_type: 'application/pdf',
              size_bytes: 1024,
              sha256: 'abc',
            },
            error: null,
          }
        },
      },
      files: {
        async verifyAgreement() { return { data: { sha256: 'abc', object_identity: 'etag', recorded_sha256: 'abc', recorded_object_identity: 'etag' }, error: null } },
        async retainAgreement(id) { return { data: { id }, error: null } },
        async retrieve(fileId, caller) {
          lastCallerSeen = caller
          return {
            data: {
              id: fileId,
              status: 'ready',
              owner_type: 'organization',
              owner_id: 'org_1',
              original_name: 'client-brief.pdf',
              content_type: 'application/pdf',
              size_bytes: 1024,
              sha256: 'abc',
            },
            error: null,
          }
        },
        async createReadUrl(_fileId, caller) {
          readUrlCalls += 1
          lastCallerSeen = caller
          return {
            data: {
              url: 'https://read.example.com/signed',
              expires_at: 1700002000,
            },
            error: null,
          }
        },
      },
      resourceLinks: {
        async create(params) {
          return {
            data: {
              id: 'rl_1',
              file_id: params.file_id,
              app_id: params.app_id,
              resource_type: params.resource_type,
              resource_id: params.resource_id,
              relation: params.relation,
              created_at: 1700000000,
            },
            error: null,
          }
        },
        async list() {
          return {
            data: { object: 'list', data: [] },
            error: null,
          }
        },
      },
    }

    expect(PROJECTS_CUSTOMERS_SOURCE_APP_ID).toBe('876-projects')

    // Org-only assertion (actorOrgId without actorUserId) MUST fail before calling storage
    const orgOnlyClientRead = await createCustomerFileReadUrl(mockStorage, {
      fileId: 'fil_1',
      audience: 'client',
      routeKey: 'projects.customerClientDocument',
      caller: {
        sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
        actorOrgId: 'org_1',
      },
    })
    expect(orgOnlyClientRead.error?.code).toBe(
      'projects/customers-document-audience-forbidden'
    )
    expect(orgOnlyClientRead.error?.httpStatus).toBe(403)
    expect(readUrlCalls).toBe(0)

    // Non-owning sourceAppId is also forbidden
    const wrongAppRead = await retrieveCustomerStorageFile(mockStorage, {
      fileId: 'fil_1',
      routeKey: 'projects.customerAgreement',
      caller: {
        sourceAppId: 'billing',
        actorUserId: 'usr_1',
        actorOrgId: 'org_1',
      },
    })
    expect(wrongAppRead.error?.code).toBe(
      'projects/customers-document-audience-forbidden'
    )

    // Mismatched routeKey for client audience is rejected
    const badRouteUpload = await createCustomerUploadSession(mockStorage, {
      route_key: 'projects.customerInternalDocument',
      audience: 'client',
      owner_type: 'organization',
      owner_id: 'org_1',
      actor_user_id: 'usr_1',
      source_app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
      file_name: 'client-brief.pdf',
      content_type: 'application/pdf',
      size_bytes: 1024,
    })
    expect(badRouteUpload.error?.code).toBe(
      'projects/customers-document-audience-forbidden'
    )

    // Authorized owning-app + user caller succeeds and strips actorOrgId
    const validCaller = buildCustomerAppFileCaller('usr_client_1')
    expect(validCaller.error).toBeNull()

    const allowedRead = await createCustomerFileReadUrl(mockStorage, {
      fileId: 'fil_1',
      audience: 'client',
      routeKey: 'projects.customerClientDocument',
      caller: {
        sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
        actorUserId: 'usr_client_1',
        actorOrgId: 'org_1',
      },
      expiresInSeconds: 300,
    })
    expect(allowedRead.error).toBeNull()
    expect(allowedRead.data?.url).toBe('https://read.example.com/signed')
    expect(readUrlCalls).toBe(1)
    expect(lastCallerSeen).toEqual({
      sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
      actorUserId: 'usr_client_1',
    })

    // Missing Storage client fails cleanly with 502
    const unavailable = await completeCustomerUploadSession(undefined, 'upl_1')
    expect(unavailable.error?.code).toBe(
      'projects/customers-storage-unavailable'
    )
    expect(unavailable.error?.httpStatus).toBe(502)

    const linked = await createCustomerResourceLink(
      mockStorage,
      {
        file_id: 'fil_1',
        app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
        resource_type: 'document_register_entry',
        resource_id: 'dre_1',
        relation: 'primary',
        owner_type: 'organization',
        owner_id: 'org_1',
        actor_user_id: 'usr_1',
      },
      { sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID, actorUserId: 'usr_1' }
    )
    expect(linked.error).toBeNull()

    const listResult = await listCustomerResourceLinks(
      mockStorage,
      {
        app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
        resource_type: 'document_register_entry',
        resource_id: 'dre_1',
      },
      { sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID, actorUserId: 'usr_1' }
    )
    expect(listResult.data).toEqual([])

    // Internal organization route permits org assertion cleanly
    const internalCaller = validateCustomerFileReadCaller({
      audience: 'internal',
      routeKey: 'projects.customerInternalDocument',
      caller: {
        sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
        actorOrgId: 'org_1',
      },
    })
    expect(internalCaller.error).toBeNull()
    expect(internalCaller.data).toEqual({
      sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
      actorOrgId: 'org_1',
    })
  })
})
