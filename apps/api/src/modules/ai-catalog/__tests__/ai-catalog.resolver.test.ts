import { beforeEach, describe, expect, it, vi } from 'vitest'

const { repository } = vi.hoisted(() => ({
  repository: {
    findModelRow: vi.fn(),
    findProviderModelRecord: vi.fn(),
    findHarnessModelRecord: vi.fn(),
    findAliasRecord: vi.fn(),
    findExternalRefRecord: vi.fn(),
    findHarness: vi.fn(),
    findRoute: vi.fn(),
    findObservationRecord: vi.fn(),
    findResolvedObservation: vi.fn(),
    upsertObservationRecord: vi.fn(),
    listModelIdentities: vi.fn(),
  },
}))

vi.mock('../ai-catalog.repository.js', () => repository)

import { attributeExecutionRuntime } from '../ai-catalog.attribution.js'
import { resolveCatalogModel } from '../ai-catalog.resolver.js'

beforeEach(() => {
  vi.clearAllMocks()
  repository.findProviderModelRecord.mockResolvedValue(null)
  repository.findHarnessModelRecord.mockResolvedValue(null)
  repository.findModelRow.mockResolvedValue(null)
  repository.findAliasRecord.mockResolvedValue(null)
  repository.findExternalRefRecord.mockResolvedValue(null)
  repository.findHarness.mockResolvedValue(null)
  repository.findRoute.mockResolvedValue(null)
  repository.findResolvedObservation.mockResolvedValue(null)
  repository.listModelIdentities.mockResolvedValue([])
  repository.upsertObservationRecord.mockImplementation(
    async (data: { id: string }) => ({
      ...data,
      occurrenceCount: 1,
    })
  )
})

describe('resolveCatalogModel', () => {
  it('resolves an exact canonical key', async () => {
    repository.findModelRow.mockResolvedValue({
      id: 'aimod_1',
      key: 'gpt-6-sol',
      familyKey: 'gpt-6',
      developerOrgKey: 'openai',
    })
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt-6-sol',
    })
    expect(result.canonicalModelKey).toBe('gpt-6-sol')
    expect(result.modelDeveloperOrgKey).toBe('openai')
    expect(result.observationId).toBeNull()
  })

  it('resolves a harness-scoped alias without rewriting the raw value', async () => {
    repository.findAliasRecord.mockResolvedValue({ modelKey: 'gpt-6.1-sol' })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gpt-6.1-sol'
        ? { id: 'a', key, familyKey: 'gpt-6', developerOrgKey: 'openai' }
        : null
    )
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt',
      harnessKey: 'junie',
    })
    expect(repository.findAliasRecord).toHaveBeenCalledWith('gpt', {
      tenantId: null,
      harnessKey: 'junie',
      routeKey: null,
    })
    expect(result.canonicalModelKey).toBe('gpt-6.1-sol')
  })

  it('resolves a gateway id on another serving provider, except for usage', async () => {
    const glm = {
      key: 'glm-5.4',
      aliases: [],
      developerOrgKey: 'zhipuai',
      providerKey: 'zhipuai',
    }
    repository.listModelIdentities.mockResolvedValue([glm])
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === glm.key ? glm : null
    )
    const input = {
      rawModelIdentifier: 'zai/glm-5.4',
      reportedProviderKey: 'deepseek',
    }

    await expect(resolveCatalogModel(input)).resolves.toMatchObject({
      canonicalModelKey: 'glm-5.4',
    })
    await expect(
      resolveCatalogModel({ ...input, matchPrefixedId: false })
    ).resolves.toMatchObject({ canonicalModelKey: null })
  })

  it('observes unknown models instead of failing', async () => {
    const result = await resolveCatalogModel({
      tenantId: 'tnt_1',
      rawModelIdentifier: 'somebrand/new-model-9',
      harnessKey: 'opencode',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tnt_1',
        rawModelIdentifier: 'somebrand/new-model-9',
        normalizedIdentifier: 'somebrand/new-model-9',
        harnessKey: 'opencode',
      })
    )
    expect(result.observationId).toEqual(expect.any(String))
  })

  it('strips a matching harness prefix before falling back to an observation', async () => {
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'claude-sonnet-5-5'
        ? {
            id: 'aimod_sonnet',
            key: 'claude-sonnet-5-5',
            familyKey: 'claude-sonnet',
            developerOrgKey: 'anthropic',
            providerKey: 'anthropic',
          }
        : null
    )
    const matched = await resolveCatalogModel({
      tenantId: 'tnt_1',
      rawModelIdentifier: 'opencode/claude-sonnet-5-5',
      harnessKey: 'opencode',
    })
    expect(matched.canonicalModelKey).toBe('claude-sonnet-5-5')
    expect(repository.upsertObservationRecord).not.toHaveBeenCalled()

    const unmatched = await resolveCatalogModel({
      tenantId: 'tnt_1',
      rawModelIdentifier: 'opencode/deepseek-v4.1-flash-free',
      harnessKey: 'opencode',
    })
    expect(unmatched.canonicalModelKey).toBeNull()
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        rawModelIdentifier: 'opencode/deepseek-v4.1-flash-free',
      })
    )
  })

  it('never throws when the catalogue is unreachable', async () => {
    repository.findModelRow.mockRejectedValue(new Error('db down'))
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'gpt-6-sol',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(result.observationId).toBeNull()
  })
})

describe('attributeExecutionRuntime', () => {
  it('uses the canonical runtime patch over legacy top-level fields', async () => {
    repository.findModelRow.mockResolvedValue({
      id: 'a',
      key: 'claude-sonnet-5-5',
      familyKey: 'claude-sonnet',
      developerOrgKey: 'anthropic',
    })
    const result = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'opencode',
      modelKey: 'claude-sonnet-5-5',
      rawModelIdentifier: 'anthropic/claude-sonnet-5-5',
      runtime: {
        harnessKey: 'something-else',
        options: [{ key: 'runtime.variant', rawKey: 'variant', value: 'max' }],
      },
    })
    expect(result.harnessKey).toBe('something-else')
    expect(result.canonicalModelKey).toBe('claude-sonnet-5-5')
    expect(result.modelDeveloperOrgKey).toBe('anthropic')
    expect(result.runtimeConfiguration.options).toContainEqual(
      expect.objectContaining({
        semanticKey: 'runtime.variant',
        source: 'unreported',
      })
    )
  })

  it('adopts a valid runtime reasoning effort and records the controller', async () => {
    const result = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'codex-cli',
      runtime: {
        controllerHarnessKey: 't3-code',
        reasoningEffort: 'high',
        rawReasoningEffort: 'high',
      },
    })
    expect(result.controllerHarnessKey).toBe('t3-code')
    expect(result.reasoningEffort).toBe('high')
    expect(result.reasoningCanonical).toBe('high')
    expect(result.canonicalModelKey).toBeNull()
  })
})

describe('identity collision regressions', () => {
  const canonical = { key: 'gpt-6-sol', providerKey: 'openai' }

  it('uses a private scoped alias before a colliding canonical name', async () => {
    repository.findAliasRecord.mockResolvedValue({
      scope: 'tenant',
      modelKey: 'private-model',
    })
    repository.findModelRow.mockImplementation(async (key: string) => ({
      key,
      providerKey: 'openai',
    }))
    const result = await resolveCatalogModel({
      tenantId: 'tenant',
      rawModelIdentifier: 'gpt-6-sol',
    })
    expect(result.canonicalModelKey).toBe('private-model')
  })

  it('does not replace a precise new runtime ID with an older legacy key', async () => {
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === canonical.key ? canonical : null
    )
    const result = await resolveCatalogModel({
      tenantId: 'tenant',
      modelKey: canonical.key,
      rawModelIdentifier: 'gpt-7-new',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({ rawModelIdentifier: 'gpt-7-new' })
    )
  })

  it('does not recognize a private deployment by its public-looking name', async () => {
    repository.findModelRow.mockResolvedValue(canonical)
    const result = await resolveCatalogModel({
      tenantId: 'tenant',
      rawModelIdentifier: canonical.key,
      reportedProviderKey: 'private-server',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(repository.findResolvedObservation).toHaveBeenCalledWith(
      expect.objectContaining({ reportedProviderKey: 'private-server' })
    )
  })

  it('resolves a serving-provider binding without confusing provider and creator', async () => {
    repository.findProviderModelRecord.mockResolvedValue({
      modelKey: canonical.key,
    })
    repository.findModelRow.mockResolvedValue(canonical)
    const result = await resolveCatalogModel({
      rawModelIdentifier: 'prod',
      reportedProviderKey: 'azure',
      routeKey: 'tenant-endpoint',
    })
    expect(repository.findProviderModelRecord).toHaveBeenCalledWith(
      'azure',
      'tenant-endpoint',
      'prod'
    )
    expect(result.canonicalModelKey).toBe(canonical.key)
    expect(result.nativeModelProviderKey).toBe('openai')
  })

  it('requires a source namespace before using an external reference', async () => {
    repository.findExternalRefRecord.mockResolvedValue({
      entityType: 'model',
      entityKey: canonical.key,
    })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === canonical.key ? canonical : null
    )
    expect(
      (await resolveCatalogModel({ rawModelIdentifier: 'external-id' }))
        .canonicalModelKey
    ).toBeNull()
    expect(repository.findExternalRefRecord).not.toHaveBeenCalled()
    expect(
      (
        await resolveCatalogModel({
          rawModelIdentifier: 'external-id',
          catalogSourceKey: 'vercel',
        })
      ).canonicalModelKey
    ).toBe(canonical.key)
  })

  it('keeps unknown harness and model identities independent', async () => {
    const result = await attributeExecutionRuntime('tenant', {
      harnessKey: 'new-harness',
      rawModelIdentifier: 'claude-private-9',
    })
    expect(result.harnessKey).toBe('new-harness')
    expect(result.rawModelIdentifier).toBe('claude-private-9')
    expect(result.canonicalModelKey).toBeNull()
  })

  it('does not infer a provider from a stale legacy key when the observed model is new', async () => {
    const result = await attributeExecutionRuntime('tenant', {
      harnessKey: 'new-harness',
      modelKey: 'gpt-6-sol',
      rawModelIdentifier: 'private/new-model',
    })
    expect(result.canonicalModelKey).toBeNull()
    expect(result.modelProviderKey).toBeNull()
  })
})

describe('effort inside model names (D08)', () => {
  const geminiNeon = {
    id: 'aimod_neon',
    key: 'gemini-4-neon',
    familyKey: 'gemini-neon',
    developerOrgKey: 'google',
    providerKey: 'google',
  }

  it('splits a canonical effort suffix on an effortInModelId harness without recording an observation', async () => {
    repository.findHarness.mockResolvedValue({
      key: 'antigravity',
      effortInModelId: true,
    })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gemini-4-neon' ? geminiNeon : null
    )

    const result = await resolveCatalogModel({
      tenantId: 'tnt_1',
      harnessKey: 'antigravity',
      rawModelIdentifier: 'gemini-4-neon-high',
    })

    expect(result).toEqual({
      canonicalModelKey: 'gemini-4-neon',
      modelFamily: 'gemini-neon',
      modelDeveloperOrgKey: 'google',
      nativeModelProviderKey: 'google',
      observationId: null,
      impliedEffort: 'high',
    })
    expect(repository.upsertObservationRecord).not.toHaveBeenCalled()
  })

  it('does not strip effort-like suffixes on harnesses without effortInModelId', async () => {
    repository.findHarness.mockResolvedValue({
      key: 'opencode',
      effortInModelId: false,
    })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'qwen-4-max'
        ? {
            id: 'aimod_qwen_max',
            key: 'qwen-4-max',
            familyKey: 'qwen',
            developerOrgKey: 'alibaba',
            providerKey: 'alibaba',
          }
        : key === 'qwen-4'
          ? {
              id: 'aimod_qwen',
              key: 'qwen-4',
              familyKey: 'qwen',
              developerOrgKey: 'alibaba',
              providerKey: 'alibaba',
            }
          : null
    )

    // Genuine model named `...-max` resolves directly with impliedEffort: null.
    const exact = await resolveCatalogModel({
      tenantId: 'tnt_1',
      harnessKey: 'opencode',
      rawModelIdentifier: 'qwen-4-max',
    })
    expect(exact.canonicalModelKey).toBe('qwen-4-max')
    expect(exact.impliedEffort).toBeNull()

    // Unknown `...-high` on a non-effortInModelId harness is NOT stripped to base.
    const unstripped = await resolveCatalogModel({
      tenantId: 'tnt_1',
      harnessKey: 'opencode',
      rawModelIdentifier: 'qwen-4-high',
    })
    expect(unstripped.canonicalModelKey).toBeNull()
    expect(unstripped.impliedEffort).toBeNull()
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({ rawModelIdentifier: 'qwen-4-high' })
    )
  })

  it('returns impliedEffort from a harness binding with impliedOptions.effort', async () => {
    repository.findHarnessModelRecord.mockResolvedValue({
      harnessKey: 'antigravity',
      modelKey: 'gemini-4-neon',
      rawModelIdentifier: 'gemini-4-neon-xhigh',
      impliedOptions: { effort: 'xhigh' },
    })
    repository.findModelRow.mockResolvedValue(geminiNeon)

    const result = await resolveCatalogModel({
      tenantId: 'tnt_1',
      harnessKey: 'antigravity',
      rawModelIdentifier: 'gemini-4-neon-xhigh',
    })

    expect(result.canonicalModelKey).toBe('gemini-4-neon')
    expect(result.impliedEffort).toBe('xhigh')
    expect(result.observationId).toBeNull()
    expect(repository.upsertObservationRecord).not.toHaveBeenCalled()
  })

  it('records an observation under the full suffixed identifier when the base does not resolve', async () => {
    repository.findHarness.mockResolvedValue({
      key: 'antigravity',
      effortInModelId: true,
    })

    const result = await resolveCatalogModel({
      tenantId: 'tnt_1',
      harnessKey: 'antigravity',
      rawModelIdentifier: 'gemini-9-future-high',
    })

    expect(result.canonicalModelKey).toBeNull()
    expect(result.impliedEffort).toBeNull()
    expect(result.observationId).toEqual(expect.any(String))
    expect(repository.upsertObservationRecord).toHaveBeenCalledWith(
      expect.objectContaining({
        rawModelIdentifier: 'gemini-9-future-high',
        normalizedIdentifier: 'gemini-9-future-high',
      })
    )
  })

  it('fills reasoningEffort, reasoningCanonical, and runtimeConfiguration source model-identifier from implied effort', async () => {
    repository.findHarness.mockResolvedValue({
      key: 'antigravity',
      organizationKey: 'google',
      effortInModelId: true,
    })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gemini-4-neon' ? geminiNeon : null
    )

    const attributed = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'antigravity',
      rawModelIdentifier: 'gemini-4-neon-high',
    })

    expect(attributed.canonicalModelKey).toBe('gemini-4-neon')
    expect(attributed.reasoningEffort).toBe('high')
    expect(attributed.reasoningCanonical).toBe('high')
    expect(attributed.runtimeConfiguration.options).toContainEqual(
      expect.objectContaining({
        semanticKey: 'reasoning.effort',
        requestedValue: 'high',
        effectiveValue: 'high',
        canonicalValue: 'high',
        source: 'model-identifier',
      })
    )
  })

  it('prefers reported effort over implied effort during attribution', async () => {
    repository.findHarness.mockResolvedValue({
      key: 'antigravity',
      organizationKey: 'google',
      effortInModelId: true,
    })
    repository.findModelRow.mockImplementation(async (key: string) =>
      key === 'gemini-4-neon' ? geminiNeon : null
    )

    const attributed = await attributeExecutionRuntime('tnt_1', {
      harnessKey: 'antigravity',
      rawModelIdentifier: 'gemini-4-neon-high',
      reasoningEffort: 'low',
    })

    expect(attributed.canonicalModelKey).toBe('gemini-4-neon')
    expect(attributed.reasoningEffort).toBe('low')
    expect(attributed.reasoningCanonical).toBe('low')
    expect(attributed.runtimeConfiguration.options).not.toContainEqual(
      expect.objectContaining({
        semanticKey: 'reasoning.effort',
        source: 'model-identifier',
      })
    )
  })
})
