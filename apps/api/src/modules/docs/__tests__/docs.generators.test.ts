import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenants: { resolveTenant: vi.fn() },
  projects: { resolveProject: vi.fn() },
  repository: { getGeneratedSection: vi.fn(), refreshSection: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => mocks.tenants)
vi.mock('../../projects/index.js', () => mocks.projects)
vi.mock('../docs.generators.repository.js', () => mocks.repository)

const generators = await import('../docs.generators.js')

function section(overrides: Record<string, unknown> = {}) {
  return {
    id: 'dsec_ref',
    tenantId: 'ten_1',
    projectId: 'prj_1',
    pageId: 'dpg_1',
    key: 'reference',
    owner: 'generated-tool-registry',
    version: 1,
    sourceFingerprint: 'fp1:old',
    generatedSource: {
      generator: 'mcp-tool-registry',
      generatorVersion: '1',
      sourceFingerprint: 'fp1:old',
      snapshotJson: { tools: [] },
    },
    ...overrides,
  }
}

const SNAPSHOT = {
  tools: [{ name: 'the docs.check workflow', description: 'One bounded Docs read.' }],
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenants.resolveTenant.mockResolvedValue({ id: 'ten_1' })
  mocks.projects.resolveProject.mockResolvedValue({ id: 'prj_1', key: 'demo' })
  mocks.repository.getGeneratedSection.mockResolvedValue(section())
  mocks.repository.refreshSection.mockImplementation(
    async (id: string, input: { version: number }) => ({ id, ...input })
  )
})

describe('refreshGeneratedSections', () => {
  it('rewrites generated sections whose fingerprint moved', async () => {
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_ref',
          generator: 'mcp-tool-registry',
          snapshot: SNAPSHOT,
        },
      ],
      verifiedSha: 'sha9',
    })
    expect(result.error).toBeNull()
    expect(result.data!.refreshed).toEqual([
      { sectionId: 'dsec_ref', version: 2 },
    ])
    expect(result.data!.skipped).toEqual([])
    const written = mocks.repository.refreshSection.mock.calls[0]![1] as {
      bodyMarkdown: string
      version: number
      sourceFingerprint: string
      verifiedRevision: string
    }
    expect(written.version).toBe(2)
    expect(written.verifiedRevision).toBe('sha9')
    expect(written.sourceFingerprint).toMatch(/^fp1:[0-9a-f]{64}$/)
    expect(written.bodyMarkdown).toContain('the docs.check workflow')
  })

  it('skips sections whose fingerprint and version are current', async () => {
    const { generateReference } = await import('@876/projects/doc-generators')
    const current = generateReference('mcp-tool-registry', SNAPSHOT)
    mocks.repository.getGeneratedSection.mockResolvedValue(
      section({
        sourceFingerprint: current.fingerprint,
        generatedSource: {
          generator: 'mcp-tool-registry',
          generatorVersion: current.generatorVersion,
          sourceFingerprint: current.fingerprint,
          snapshotJson: SNAPSHOT,
        },
      })
    )
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_ref',
          generator: 'mcp-tool-registry',
          snapshot: SNAPSHOT,
        },
      ],
      verifiedSha: 'sha9',
    })
    expect(result.data!.refreshed).toEqual([])
    expect(result.data!.skipped).toEqual(['dsec_ref'])
    expect(mocks.repository.refreshSection).not.toHaveBeenCalled()
  })

  it('refuses authored sections and generator mismatches without writing', async () => {
    mocks.repository.getGeneratedSection
      .mockResolvedValueOnce(section({ owner: 'authored' }))
      .mockResolvedValueOnce(section({ owner: 'generated-openapi' }))
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_a',
          generator: 'mcp-tool-registry',
          snapshot: SNAPSHOT,
        },
        {
          sectionId: 'dsec_b',
          generator: 'mcp-tool-registry',
          snapshot: SNAPSHOT,
        },
      ],
      verifiedSha: null,
    })
    expect(result.error).toBeNull()
    expect(result.data!.refreshed).toEqual([])
    expect(result.data!.skipped).toEqual(['dsec_a', 'dsec_b'])
    expect(result.data!.warnings).toHaveLength(2)
    expect(mocks.repository.refreshSection).not.toHaveBeenCalled()
  })

  it('rejects unknown generators', async () => {
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_ref',
          generator: 'unsupported-generator' as 'mcp-tool-registry',
          snapshot: {},
        },
      ],
      verifiedSha: null,
    })
    expect(result.data).toBeNull()
    expect(result.error).toMatchObject({ code: 'projects/invalid-request' })
  })

  it('skips invalid snapshots with a warning instead of failing the batch', async () => {
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_ref',
          generator: 'mcp-tool-registry',
          snapshot: { tools: 'nope' },
        },
      ],
      verifiedSha: null,
    })
    expect(result.error).toBeNull()
    expect(result.data!.refreshed).toEqual([])
    expect(result.data!.warnings).toHaveLength(1)
  })

  it('writes §3.1 allowlisted Markdoc validated by validateMarkdoc when refreshing sections', async () => {
    const { validateMarkdoc } = await import('@876/projects/docs-markdoc')
    mocks.repository.getGeneratedSection.mockResolvedValueOnce(
      section({
        owner: 'generated-openapi',
        generatedSource: {
          generator: 'openapi',
          generatorVersion: '1',
          sourceFingerprint: 'fp1:old',
          snapshotJson: { title: 'Old', operations: [] },
        },
      })
    )
    const result = await generators.refreshGeneratedSections('org_1', 'demo', {
      sections: [
        {
          sectionId: 'dsec_ref',
          generator: 'openapi',
          snapshot: {
            title: 'Billing API',
            operations: [
              {
                operationId: 'createCustomer',
                method: 'POST',
                path: '/v1/customers',
                summary: 'Create a customer',
                auth: 'Bearer token',
              },
            ],
          },
        },
      ],
      verifiedSha: 'sha10',
    })
    expect(result.error).toBeNull()
    expect(result.data!.refreshed).toHaveLength(1)
    const written = mocks.repository.refreshSection.mock.calls[0]![1] as {
      bodyMarkdown: string
    }
    expect(written.bodyMarkdown).toContain('{% endpoint')
    expect(written.bodyMarkdown).toContain('/v1/customers')
    expect(validateMarkdoc(written.bodyMarkdown).errors).toEqual([])
  })
})
