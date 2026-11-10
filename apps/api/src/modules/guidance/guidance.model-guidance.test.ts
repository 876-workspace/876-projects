import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  guidanceResolveInputSchema,
  systemGuidanceSeed,
} from '@876/projects/guidance'

const repository = vi.hoisted(() => ({
  list: vi.fn(),
  published: vi.fn(),
  publishedVersion: vi.fn(),
  retrieveExact: vi.fn(),
  create: vi.fn(),
  draft: vi.fn(),
  projectBelongsToTenant: vi.fn(),
  leadTeamId: vi.fn(),
  issueTeamId: vi.fn(),
  recordExposure: vi.fn(),
  runProjectId: vi.fn(),
}))
vi.mock('./guidance.repository.js', () => repository)
const delivery = vi.hoisted(() => ({
  retrieveExecution: vi.fn(),
}))
vi.mock('../delivery/index.js', () => ({
  resolveEnabledTenant: async () => ({ data: { id: 'ten_a' }, error: null }),
  retrieveExecution: delivery.retrieveExecution,
  getCompactRunContext: vi.fn(),
  listReportsByExecution: vi.fn(),
}))
const preferences = vi.hoisted(() => ({ agentPreferences: vi.fn() }))
vi.mock('../preferences/index.js', () => preferences)
vi.mock('../harness-sessions/index.js', () => ({ retrieveSession: vi.fn() }))
const sources = vi.hoisted(() => ({ sourcedGuidance: vi.fn() }))
vi.mock('./guidance.sources.js', () => sources)
const catalog = vi.hoisted(() => ({ resolveCatalogModel: vi.fn() }))
vi.mock('../ai-catalog/index.js', () => catalog)

const { setProvidersForTest } = await import('../../providers/index.js')
const service = await import('./guidance.service.js')

const capabilities = (modelGuidance: boolean) => ({
  getCapabilities: async () => ({ modelGuidance }),
})
const enable = (modelGuidance: boolean) =>
  setProvidersForTest({
    runtimeFeatures: capabilities(modelGuidance),
  } as never)

const seed = systemGuidanceSeed.find(
  (e) => e.artifact.slug === 'projects-core'
)!
const base = {
  artifact: {
    ...seed.artifact,
    status: 'published' as const,
    managedBy: 'seed' as const,
    canaryRevisionId: null,
    createdAt: 1,
    updatedAt: 1,
  },
  revision: { ...seed.revision, revision: 1, source: 'seed' as const },
}
const guide = (
  id: string,
  slug: string,
  applicability: Record<string, string[]>,
  kind: 'model-guide' | 'harness-guide' = 'model-guide'
) => ({
  artifact: {
    ...base.artifact,
    id,
    slug,
    kind,
    stableRevisionId: `${id}_r`,
  },
  revision: {
    ...base.revision,
    id: `${id}_r`,
    guidanceId: id,
    enforcement: 'recommended' as const,
    applicability: { ...base.revision.applicability, ...applicability },
  },
})
const entries = [
  {
    ...base,
    artifact: { ...base.artifact, id: 'core', stableRevisionId: 'core_r' },
    revision: { ...base.revision, id: 'core_r', guidanceId: 'core' },
  },
  guide('dev', 'models/google', { modelDevelopers: ['google'] }),
  guide('fam', 'models/gemini-flash', { modelFamilies: ['gemini-3.8-flash'] }),
  guide('mod', 'models/gemini-high', { models: ['gemini-3.8-flash-high'] }),
  guide('agy', 'harness/agy', { harnesses: ['agy'] }, 'harness-guide'),
]
const gemini = {
  canonicalModelKey: 'gemini-3.8-flash-high',
  modelFamily: 'gemini-3.8-flash',
  modelDeveloperOrgKey: 'google',
}
const unknown = {
  canonicalModelKey: null,
  modelFamily: null,
  modelDeveloperOrgKey: null,
}
const slugs = (items: { slug: string }[]) => items.map((i) => i.slug)
const all = (r: {
  required: unknown[]
  recommended: unknown[]
  optional: unknown[]
}) =>
  [...r.required, ...r.recommended, ...r.optional] as {
    slug: string
    modelMatch?: string
  }[]

beforeEach(() => {
  vi.resetAllMocks()
  enable(true)
  preferences.agentPreferences.mockResolvedValue([])
  sources.sourcedGuidance.mockResolvedValue([])
  repository.published.mockResolvedValue(entries)
  repository.publishedVersion.mockResolvedValue(0)
  repository.projectBelongsToTenant.mockResolvedValue(true)
  repository.leadTeamId.mockResolvedValue(null)
  repository.issueTeamId.mockResolvedValue(null)
  repository.create.mockImplementation(async (v) => v)
  catalog.resolveCatalogModel.mockImplementation(
    async (i: { rawModelIdentifier: string | null }) =>
      i.rawModelIdentifier === 'gemini-3.8-flash-high' ? gemini : unknown
  )
})

const parse = (v: Record<string, unknown> = {}) =>
  guidanceResolveInputSchema.parse({ repoContract: 'current', ...v })

describe('Model guidance in Community', () => {
  beforeEach(() => enable(false))
  it('refuses to create a model guide', async () => {
    const result = await service.create(
      'org_a',
      { kind: 'model-guide', slug: 'models/x' } as never,
      { actorId: 'a' } as never
    )
    expect(result).toMatchObject({ code: 'projects/capability-unavailable' })
    expect(repository.create).not.toHaveBeenCalled()
  })
  it('refuses to draft a stored model guide', async () => {
    repository.retrieveExact.mockResolvedValue({
      kind: 'model-guide',
      id: 'g',
      protected: false,
    })
    const result = await service.draft(
      'org_a',
      'models/x',
      { scopeType: 'organization', scopeId: 'org_a' },
      { applicability: { models: ['x'] } } as never,
      { actorId: 'a' } as never
    )
    expect(result).toMatchObject({ code: 'projects/capability-unavailable' })
    expect(repository.draft).not.toHaveBeenCalled()
  })
  it('returns no model guide and no unresolved warning', async () => {
    const result = await service.resolve(
      'org_a',
      parse({
        model: 'gemini-3.8-flash-high',
        harnessKey: 'agy',
        targets: [{ harness: 'agy', model: 'unknown-x' }],
      })
    )
    if ('code' in result) throw new Error('unexpected error')
    expect(all(result).map((i) => i.slug)).not.toContain('models/google')
    expect(result.warnings.map((w) => w.code)).not.toContain('MODEL_UNRESOLVED')
    expect(result.targets[0]).toMatchObject({
      resolved: { harnessKey: 'agy', modelKey: null, modelFamily: null },
    })
    expect(slugs(result.targets[0]!.guidance)).toEqual(['harness/agy'])
    expect(catalog.resolveCatalogModel).not.toHaveBeenCalled()
  })
  it('treats a provider error as off', async () => {
    setProvidersForTest({
      runtimeFeatures: {
        getCapabilities: async () => {
          throw new Error('down')
        },
      },
    } as never)
    const result = await service.create(
      'org_a',
      { kind: 'model-guide', slug: 'models/x' } as never,
      { actorId: 'a' } as never
    )
    expect(result).toMatchObject({ code: 'projects/capability-unavailable' })
  })
})

describe('Model guidance in Cloud', () => {
  it('requires applicability on draft', async () => {
    repository.retrieveExact.mockResolvedValue({
      kind: 'model-guide',
      id: 'g',
      protected: false,
    })
    const result = await service.draft(
      'org_a',
      'models/x',
      { scopeType: 'organization', scopeId: 'org_a' },
      {
        applicability: { modelDevelopers: [], modelFamilies: [], models: [] },
      } as never,
      { actorId: 'a' } as never
    )
    expect(result).toMatchObject({
      code: 'projects/model-guide-applicability-required',
    })
  })
  it('matches an execution at developer, family and model level', async () => {
    delivery.retrieveExecution.mockResolvedValue({
      data: {
        harnessKey: 'agy',
        modelKey: null,
        rawModelIdentifier: 'gemini-3.8-flash-high',
        parentExecutionId: null,
        role: 'worker',
        runId: null,
      },
      error: null,
    })
    const result = await service.resolve(
      'org_a',
      parse({ executionId: 'exe_1' })
    )
    if ('code' in result) throw new Error('unexpected error')
    const found = all(result)
    expect(found.find((i) => i.slug === 'models/google')?.modelMatch).toBe(
      'developer'
    )
    expect(
      found.find((i) => i.slug === 'models/gemini-flash')?.modelMatch
    ).toBe('family')
    expect(found.find((i) => i.slug === 'models/gemini-high')?.modelMatch).toBe(
      'model'
    )
  })
  it('matches input.model without an execution', async () => {
    const result = await service.resolve(
      'org_a',
      parse({ model: 'gemini-3.8-flash-high' })
    )
    if ('code' in result) throw new Error('unexpected error')
    expect(all(result).map((i) => i.slug)).toContain('models/gemini-high')
  })
  it('resolves targets and warns once for an unknown model', async () => {
    const result = await service.resolve(
      'org_a',
      parse({
        targets: [
          { harness: 'agy', model: 'gemini-3.8-flash-high' },
          { model: 'unknown-x' },
        ],
      })
    )
    if ('code' in result) throw new Error('unexpected error')
    expect(slugs(result.targets[0]!.guidance)).toEqual([
      'harness/agy',
      'models/google',
      'models/gemini-flash',
      'models/gemini-high',
    ])
    expect(result.targets[0]!.resolved).toEqual({
      harnessKey: 'agy',
      modelKey: 'gemini-3.8-flash-high',
      modelFamily: 'gemini-3.8-flash',
    })
    expect(result.targets[1]).toMatchObject({ resolved: null, guidance: [] })
    const warnings = result.warnings.filter(
      (w) => w.code === 'MODEL_UNRESOLVED'
    )
    expect(warnings).toEqual([
      {
        code: 'MODEL_UNRESOLVED',
        message:
          'Model unknown-x is not in the AI catalog, so no model guidance applies to it. Check the model id with ai_catalog_models_list.',
      },
    ])
  })
  it('never records catalog observations', async () => {
    await service.resolve(
      'org_a',
      parse({ model: 'gemini-3.8-flash-high', targets: [{ model: 'x' }] })
    )
    expect(catalog.resolveCatalogModel).toHaveBeenCalled()
    for (const [arg] of catalog.resolveCatalogModel.mock.calls)
      expect(arg).toMatchObject({ recordObservation: false })
  })
})

describe('modelGuidanceForExecution', () => {
  const input = {
    executionId: 'exe_1',
    projectId: 'prj_1',
    workIntent: 'implementation' as const,
  }
  beforeEach(() => {
    delivery.retrieveExecution.mockResolvedValue({
      data: {
        harnessKey: 'agy',
        modelKey: null,
        rawModelIdentifier: 'gemini-3.8-flash-high',
      },
      error: null,
    })
  })
  it('returns model guides ordered developer, family, model', async () => {
    const result = await service.modelGuidanceForExecution('org_a', input)
    expect(result.model).toBe('gemini-3.8-flash-high')
    expect(slugs(result.guidance)).toEqual([
      'models/google',
      'models/gemini-flash',
      'models/gemini-high',
    ])
  })
  it('returns nothing when the capability is off or the model is unknown', async () => {
    enable(false)
    expect(await service.modelGuidanceForExecution('org_a', input)).toEqual({
      model: null,
      guidance: [],
    })
    enable(true)
    catalog.resolveCatalogModel.mockResolvedValue(unknown)
    expect(await service.modelGuidanceForExecution('org_a', input)).toEqual({
      model: null,
      guidance: [],
    })
  })
  it('never throws', async () => {
    delivery.retrieveExecution.mockRejectedValue(new Error('boom'))
    expect(await service.modelGuidanceForExecution('org_a', input)).toEqual({
      model: null,
      guidance: [],
    })
  })
})
