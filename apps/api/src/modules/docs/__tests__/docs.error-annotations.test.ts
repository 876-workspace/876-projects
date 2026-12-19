import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  software: {
    findProjectSource: vi.fn(),
    findErrorEntityByCode: vi.fn(),
  },
  repository: {
    snapshotsForProject: vi.fn(),
    annotateError: vi.fn(),
    draftErrorAnnotation: vi.fn(),
  },
}))
vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../../software/index.js', () => mocks.software)
vi.mock('../docs.collectors.repository.js', () => mocks.repository)
vi.mock('../docs.generators.js', () => ({}))
vi.mock('../docs.publication.repository.js', () => ({
  PublicationEvidenceError: class extends Error {},
}))

import { annotateError } from '../docs.collectors.js'

const input = {
  annotation: { meaning: 'The issue is gone.', expectedVersion: 0 },
  evidence: { origin: 'agent-inferred' as const, sources: [] },
}
const content = {
  meaning: 'The issue is gone.',
  trigger: '',
  recovery: '',
  notes: '',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1' })
  mocks.repository.snapshotsForProject.mockResolvedValue([])
})

describe('error annotations attach to error entities (D11)', () => {
  it('stores a propose-only annotation as a draft without touching the published one', async () => {
    mocks.software.findErrorEntityByCode.mockResolvedValue({
      id: 'swent_err',
      key: 'error:apps/api/acme/issue-not-found',
      lifecycle: 'active',
    })
    mocks.repository.draftErrorAnnotation.mockResolvedValue({
      row: {
        version: 0,
        draftProvenance: {
          origin: 'agent-inferred',
          trust: 'agent-attested',
          sources: [],
          verifiedAt: 1,
        },
      },
      draft: content,
    })
    const result = await annotateError(
      'org_1',
      'prj_1',
      'acme/issue-not-found',
      input,
      { draftOnly: true, executionId: 'agex_1' }
    )
    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      status: 'drafted',
      entityId: 'swent_err',
      reference: 'unchanged',
      annotation: { code: 'acme/issue-not-found', version: 0, content },
    })
    expect(mocks.repository.draftErrorAnnotation).toHaveBeenCalledWith(
      'ten_1',
      'prj_1',
      'acme/issue-not-found',
      input.annotation,
      expect.objectContaining({ trust: 'agent-attested' }),
      'agex_1'
    )
    expect(mocks.repository.annotateError).not.toHaveBeenCalled()
  })

  it('publishes for a code that only discovery stored, with no registry to refresh', async () => {
    mocks.software.findErrorEntityByCode.mockResolvedValue({
      id: 'swent_err',
      key: 'error:./REPORT_NOT_FOUND',
      lifecycle: 'active',
    })
    mocks.repository.annotateError.mockResolvedValue({
      changed: true,
      row: {
        version: 1,
        annotation: content,
        provenance: {
          origin: 'agent-inferred',
          trust: 'agent-attested',
          sources: [],
          verifiedAt: 1,
        },
      },
    })
    const result = await annotateError(
      'org_1',
      'prj_1',
      'REPORT_NOT_FOUND',
      input
    )
    expect(result.data).toMatchObject({
      status: 'updated',
      entityId: 'swent_err',
      reference: 'unchanged',
      retryable: false,
    })
  })

  it('still refuses a code that is neither collected nor discovered', async () => {
    mocks.software.findErrorEntityByCode.mockResolvedValue(null)
    const result = await annotateError(
      'org_1',
      'prj_1',
      'acme/unknown',
      input,
      {
        draftOnly: true,
      }
    )
    expect(result.error?.code).toBe('projects/invalid-request')
    expect(mocks.repository.draftErrorAnnotation).not.toHaveBeenCalled()
  })
})
