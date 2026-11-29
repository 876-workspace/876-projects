import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DelegationTokenClaims } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  verify: vi.fn(),
  retrieveTenant: vi.fn(),
  retrieveProjectById: vi.fn(),
  retrieveProjectByKey: vi.fn(),
}))

vi.mock('../delivery.delegation-service.js', () => ({
  verifyDelegationToken: mocks.verify,
  delegationTokenOwnedByParent: vi.fn(async () => false),
}))
vi.mock('../delivery.execution-service.js', () => ({
  retrieveExecution: vi.fn(),
  retrieveCheck: vi.fn(),
  listRunAssignedIssueIds: vi.fn(async () => ({ data: [], error: null })),
}))
vi.mock('../../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
vi.mock('../../issues/index.js', () => ({ retrieve: vi.fn() }))
vi.mock('../../run-tasks/index.js', () => ({ listRunTasks: vi.fn() }))
vi.mock('../delivery.plan-service.js', () => ({
  retrieveBrief: vi.fn(),
  retrieveStep: vi.fn(),
}))
vi.mock('../delivery.report-service.js', () => ({
  listReportsByExecution: vi.fn(),
  retrieveExecutionReport: vi.fn(),
}))
vi.mock('../delivery.access-service.js', () => ({
  retrieveAccessRequest: vi.fn(),
}))
vi.mock('../delivery.commands-service.js', () => ({
  retrieveDaemonCommand: vi.fn(),
}))
vi.mock('../../glossary/index.js', () => ({
  findTermProjectId: vi.fn(),
  isKnowledgeSourceInProject: vi.fn(),
  isRepositoryInProject: vi.fn(),
}))
vi.mock('../../tenants/tenants.repository.js', () => ({
  retrieveByOrganization: mocks.retrieveTenant,
}))
vi.mock('../../projects/projects.repository.js', () => ({
  retrieve: mocks.retrieveProjectById,
  retrieveByKey: mocks.retrieveProjectByKey,
}))
vi.mock('../../custom-fields/project-custom-fields.repository.js', () => ({
  listProjectCustomFieldValues: vi.fn(async () => []),
}))
vi.mock('../../coordination/index.js', () => ({
  getSubjectCadenceStatesMany: vi.fn(async () => new Map()),
}))

// Real authorizeWorkerRequest wired to the REAL projects.service.retrieve.
const { authorizeWorkerRequest } = await import(
  '../delivery.worker-authorization.js'
)

const TENANT = {
  id: 'ten_1',
  organizationId: 'org_1',
  triageProjectId: 'prj_triage',
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
}

const makeProjectRow = (id: string, key: string) => ({
  id,
  tenantId: TENANT.id,
  name: `Project ${key}`,
  key,
  slug: key.toLowerCase(),
  description: null,
  leadUserId: null,
  leadMembershipId: null,
  visibility: 'organization',
  status: 'active',
  health: 'no-signal',
  priority: 'none',
  updateCadence: 'off',
  startDate: null,
  targetDate: null,
  startDatePrecision: 'day',
  targetDatePrecision: 'day',
  nextIssueNumber: 1,
  customerId: null,
  defaultWorkItemTypeId: null,
  position: 0,
  revision: 0,
  archivedAt: null,
  createdAt: 1787767200n,
  updatedAt: 1787767200n,
  _count: { members: 0 },
})

const GRANTED_PROJECT = makeProjectRow('prj_1', 'PROJ')
const OTHER_PROJECT = makeProjectRow('prj_2', 'OTHER')

const grant: DelegationTokenClaims = {
  object: 'projects.delegation-claims',
  executionId: 'agex_worker_1',
  parentExecutionId: 'agex_orch_1',
  projectId: 'prj_1',
  runId: 'run_1',
  issueIds: ['iss_1'],
  capabilities: ['projects.read', 'software.read', 'software_change.propose'],
  expiresAt: 9999999999,
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.verify.mockResolvedValue({ data: grant, error: null })
  mocks.retrieveTenant.mockResolvedValue(TENANT)
  // Strict storage behaviour: retrieve matches ONLY by id; retrieveByKey matches ONLY by key.
  mocks.retrieveProjectById.mockImplementation(
    async (_tenantId: string, id: string) =>
      id === GRANTED_PROJECT.id
        ? GRANTED_PROJECT
        : id === OTHER_PROJECT.id
          ? OTHER_PROJECT
          : null
  )
  mocks.retrieveProjectByKey.mockImplementation(
    async (_tenantId: string, key: string) =>
      key === GRANTED_PROJECT.key
        ? GRANTED_PROJECT
        : key === OTHER_PROJECT.key
          ? OTHER_PROJECT
          : null
  )
})

describe('worker project-key authorization through real projects.service.retrieve (Blocker 3)', () => {
  it('authorizes granted project key PROJ and denies foreign key OTHER without a mock accepting PROJ', async () => {
    const projectGet = await authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_worker',
      method: 'GET',
      route: '/projects/:projectId',
      params: { projectId: 'PROJ' },
      body: {},
    })
    expect(projectGet).toBe(true)

    const statementsGet = await authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_worker',
      method: 'GET',
      route: '/projects/:projectId/statements',
      params: { projectId: 'PROJ' },
      body: {},
    })
    expect(statementsGet).toBe(true)

    const glossaryGet = await authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_worker',
      method: 'GET',
      route: '/glossary-terms',
      params: {},
      query: { project: 'PROJ' },
      body: {},
    })
    expect(glossaryGet).toBe(true)

    const foreignKeyGet = await authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_worker',
      method: 'GET',
      route: '/projects/:projectId/statements',
      params: { projectId: 'OTHER' },
      body: {},
    })
    expect(foreignKeyGet).toBe(false)

    const unknownKeyGet = await authorizeWorkerRequest({
      organizationId: 'org_1',
      token: 'pjdt_worker',
      method: 'GET',
      route: '/projects/:projectId',
      params: { projectId: 'NOPE' },
      body: {},
    })
    expect(unknownKeyGet).toBe(false)
  })
})
