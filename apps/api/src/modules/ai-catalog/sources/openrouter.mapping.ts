import type {
  AiLifecycle,
  AiRuntimeOptionDescriptor,
} from '@876/projects/ai-runtime'
import {
  formatTitleCaseSlug,
  mapReasoningOptionsToDescriptors,
  type ExistingModelIdentity,
} from './models-dev.mapping.js'
import type { ModelsDevReasoningOption } from './models-dev.js'
import type { OpenRouterModel, ParsedOpenRouterCatalog } from './openrouter.js'

export const OPENROUTER_SOURCE_KEY = 'openrouter'
export const OPENROUTER_PROVIDER_KEY = 'openrouter'

// Verified against models.dev snapshot lab keys (2026-12-06).
export const OPENROUTER_AUTHOR_TO_LAB: Readonly<Record<string, string>> = {
  bytedance: 'bytedance-seed',
  elorian: 'elorian-labs',
  'ibm-granite': 'ibm',
  'meta-llama': 'meta',
  mistralai: 'mistral',
  qwen: 'alibaba',
  'x-ai': 'xai',
  'z-ai': 'zhipuai',
}

export type MappedOpenRouterOrganization = {
  key: string
  name: string
  type: 'company'
  status: 'active'
  verificationStatus: 'ecosystem-observed'
  sourceKey: typeof OPENROUTER_SOURCE_KEY
}

export type MappedOpenRouterProvider = {
  key: string
  name: string
  organizationKey: string | null
  documentationUrl: string | null
  sourceKey: typeof OPENROUTER_SOURCE_KEY
}

export type MappedOpenRouterModel = {
  key: string
  name: string
  description: string | null
  familyKey: null
  developerOrgKey: string
  providerKey: string
  upstreamModelId: string
  contextWindow: number | null
  maxOutputTokens: number | null
  releasedAt: bigint | null
  knowledgeCutoff: string | null
  openWeights: boolean | null
  lifecycle: AiLifecycle
  recordClass: 'canonical'
  verificationStatus: 'ecosystem-observed'
  capabilities: Record<string, boolean>
  metadata: {
    reasoningOptions?: ModelsDevReasoningOption[]
  } | null
  sourceKey: typeof OPENROUTER_SOURCE_KEY
}

export type MappedOpenRouterExternalRef = {
  entityType: 'model'
  entityKey: string
  sourceKey: typeof OPENROUTER_SOURCE_KEY
  externalId: string
  externalUrl: string
}

export type MappedOpenRouterProviderModel = {
  providerKey: typeof OPENROUTER_PROVIDER_KEY
  modelKey: string
  routeKey: null
  routeIdentity: ''
  rawModelIdentifier: string
  status: 'active'
  optionDescriptors: AiRuntimeOptionDescriptor[]
  metadata: {
    pricing: Record<string, unknown> | null
    canonicalSlug: string | null
    expirationDate: string | null
    variant?: 'free'
  }
  sourceKey: typeof OPENROUTER_SOURCE_KEY
}

export type OpenRouterMappingConflict = {
  bareKey: string
  incomingId: string
  existingKey: string
  existingDeveloper: string
  assignedKey: string
  reason: string
}

export type OpenRouterResolutionCounts = {
  byProviderModel: number
  byExternalRef: number
  byHuggingFace: number
  byNormalizedKey: number
  created: number
}

export type OpenRouterSkippedCounts = {
  rollingAlias: number
  batchVariant: number
  freeVariantAliased: number
  freeVariantUnmatched: number
}

export type OpenRouterExistingCatalog = {
  existingModelsByKey?: ReadonlyMap<string, ExistingModelIdentity>
  existingOpenRouterProviderModels?: ReadonlyMap<string, string>
  existingOpenRouterExternalRefs?: ReadonlyMap<string, string>
  existingHuggingFaceExternalRefs?: ReadonlyMap<string, string>
  existingOrganizationKeys?: ReadonlySet<string>
  existingProviderKeys?: ReadonlySet<string>
}

export type MappedOpenRouterCatalog = {
  organizations: MappedOpenRouterOrganization[]
  providers: MappedOpenRouterProvider[]
  modelsToCreate: MappedOpenRouterModel[]
  externalRefs: MappedOpenRouterExternalRef[]
  providerModels: MappedOpenRouterProviderModel[]
  resolution: OpenRouterResolutionCounts
  skipped: OpenRouterSkippedCounts
  conflicts: OpenRouterMappingConflict[]
}

export function mapOpenRouterAuthorToLab(author: string): string {
  const lowered = author.trim().toLowerCase()
  return OPENROUTER_AUTHOR_TO_LAB[lowered] ?? lowered
}

export function normalizeModelSlug(slug: string): string {
  return slug.trim().toLowerCase().replace(/\./g, '-')
}

export function extractOpenRouterModelName(rawName: string): string {
  const trimmed = rawName.trim()
  const idx = trimmed.indexOf(': ')
  if (idx >= 0) {
    const after = trimmed.slice(idx + 2).trim()
    if (after.length > 0) return after
  }
  return trimmed
}

function splitOpenRouterId(id: string): { author: string; bareName: string } {
  const slash = id.indexOf('/')
  return {
    author: id.slice(0, slash),
    bareName: id.slice(slash + 1),
  }
}

function positiveIntOrNull(value: number | null | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return null
  return Math.trunc(value)
}

function positiveUnixSecondsOrNull(
  value: number | null | undefined
): bigint | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return null
  return BigInt(Math.trunc(value))
}

export function mapOpenRouterCapabilities(
  model: OpenRouterModel
): Record<string, boolean> {
  const input = new Set(model.architecture?.input_modalities ?? [])
  const output = new Set(model.architecture?.output_modalities ?? [])
  const params = new Set(model.supported_parameters ?? [])
  return {
    toolCall: params.has('tools'),
    reasoning:
      params.has('reasoning') ||
      params.has('include_reasoning') ||
      Boolean(model.reasoning),
    attachment:
      input.has('image') ||
      input.has('file') ||
      input.has('audio') ||
      input.has('video'),
    structuredOutput: params.has('structured_outputs'),
    temperature: params.has('temperature'),
    inputText: input.has('text'),
    inputImage: input.has('image'),
    inputAudio: input.has('audio'),
    inputVideo: input.has('video'),
    inputPdf: input.has('file'),
    outputText: output.has('text'),
    outputImage: output.has('image'),
    outputAudio: output.has('audio'),
    outputVideo: output.has('video'),
  }
}

function buildReasoningOptions(
  model: OpenRouterModel
): ModelsDevReasoningOption[] | undefined {
  const values = (model.reasoning?.supported_efforts ?? []).filter(
    (value): value is string =>
      typeof value === 'string' && value.trim().length > 0
  )
  if (values.length === 0) return undefined
  return [{ type: 'effort', values }]
}

type ResolutionStep =
  'byProviderModel' | 'byExternalRef' | 'byHuggingFace' | 'byNormalizedKey'

export function mapOpenRouterCatalog(
  parsed: ParsedOpenRouterCatalog,
  existing: OpenRouterExistingCatalog = {}
): MappedOpenRouterCatalog {
  const existingModelsByKey =
    existing.existingModelsByKey ?? new Map<string, ExistingModelIdentity>()
  const existingOpenRouterProviderModels =
    existing.existingOpenRouterProviderModels ?? new Map<string, string>()
  const existingOpenRouterExternalRefs =
    existing.existingOpenRouterExternalRefs ?? new Map<string, string>()
  const existingHuggingFaceExternalRefs =
    existing.existingHuggingFaceExternalRefs ?? new Map<string, string>()
  const existingOrganizationKeys =
    existing.existingOrganizationKeys ?? new Set<string>()
  const existingProviderKeys =
    existing.existingProviderKeys ?? new Set<string>()

  // Index existing models by (developer, normalizedKey) for step 4.
  const modelsByDevAndNormalizedKey = new Map<string, ExistingModelIdentity[]>()
  for (const model of existingModelsByKey.values()) {
    const dev = model.developerOrgKey ?? model.providerKey
    if (!dev) continue
    const composite = `${dev.toLowerCase()}\0${normalizeModelSlug(model.key)}`
    const bucket = modelsByDevAndNormalizedKey.get(composite)
    if (bucket) bucket.push(model)
    else modelsByDevAndNormalizedKey.set(composite, [model])
  }

  const resolveExisting = (
    id: string,
    canonicalSlug: string | null,
    huggingFaceId: string | null
  ): { modelKey: string; step: ResolutionStep } | null => {
    // 1. AiProviderModel with providerKey 'openrouter' and rawModelIdentifier = id
    const byProvider = existingOpenRouterProviderModels.get(id)
    if (byProvider) return { modelKey: byProvider, step: 'byProviderModel' }

    // 2. External ref (sourceKey 'openrouter') with externalId = id or canonical_slug
    const byRefId = existingOpenRouterExternalRefs.get(id)
    if (byRefId) return { modelKey: byRefId, step: 'byExternalRef' }
    if (canonicalSlug) {
      const byRefSlug = existingOpenRouterExternalRefs.get(canonicalSlug)
      if (byRefSlug) return { modelKey: byRefSlug, step: 'byExternalRef' }
    }

    // 3. hugging_face_id against external refs with sourceKey 'huggingface'
    if (huggingFaceId) {
      const byHf = existingHuggingFaceExternalRefs.get(huggingFaceId)
      if (byHf) return { modelKey: byHf, step: 'byHuggingFace' }
    }

    // 4. Bare part after '/', normalized, as an exact AiModel.key when the
    //    mapped author equals the model's developer.
    const { author, bareName } = splitOpenRouterId(id)
    const lab = mapOpenRouterAuthorToLab(author)
    const exactModel = existingModelsByKey.get(bareName)
    if (exactModel) {
      const owner = (
        exactModel.developerOrgKey ?? exactModel.providerKey
      )?.toLowerCase()
      if (owner === lab) {
        return { modelKey: exactModel.key, step: 'byNormalizedKey' }
      }
    }
    const bucket = modelsByDevAndNormalizedKey.get(
      `${lab}\0${normalizeModelSlug(bareName)}`
    )
    if (bucket && bucket.length === 1) {
      return { modelKey: bucket[0]!.key, step: 'byNormalizedKey' }
    }

    return null
  }

  const skipped: OpenRouterSkippedCounts = {
    rollingAlias: 0,
    batchVariant: 0,
    freeVariantAliased: 0,
    freeVariantUnmatched: 0,
  }
  const resolution: OpenRouterResolutionCounts = {
    byProviderModel: 0,
    byExternalRef: 0,
    byHuggingFace: 0,
    byNormalizedKey: 0,
    created: 0,
  }

  const regularModels: OpenRouterModel[] = []
  const freeModels: OpenRouterModel[] = []

  for (const model of parsed.models) {
    if (model.id.startsWith('~')) {
      skipped.rollingAlias += 1
      continue
    }
    if (model.id.endsWith(':batch')) {
      skipped.batchVariant += 1
      continue
    }
    if (model.id.endsWith(':free')) {
      freeModels.push(model)
      continue
    }
    regularModels.push(model)
  }

  // Deterministic ordering by id.
  regularModels.sort((a, b) => a.id.localeCompare(b.id))
  freeModels.sort((a, b) => a.id.localeCompare(b.id))

  const organizationsByKey = new Map<string, MappedOpenRouterOrganization>()
  const providersByKey = new Map<string, MappedOpenRouterProvider>()
  const modelsToCreate: MappedOpenRouterModel[] = []
  const externalRefsById = new Map<string, MappedOpenRouterExternalRef>()
  const providerModelsByRawId = new Map<string, MappedOpenRouterProviderModel>()
  const conflicts: OpenRouterMappingConflict[] = []

  const claimedIncomingKey = new Map<string, { id: string; lab: string }>()
  const resolvedByOpenRouterId = new Map<string, string>()

  const ensureOrgAndProvider = (lab: string) => {
    if (!existingOrganizationKeys.has(lab) && !organizationsByKey.has(lab)) {
      organizationsByKey.set(lab, {
        key: lab,
        name: formatTitleCaseSlug(lab),
        type: 'company',
        status: 'active',
        verificationStatus: 'ecosystem-observed',
        sourceKey: OPENROUTER_SOURCE_KEY,
      })
    }
    if (!existingProviderKeys.has(lab) && !providersByKey.has(lab)) {
      providersByKey.set(lab, {
        key: lab,
        name: formatTitleCaseSlug(lab),
        organizationKey: lab,
        documentationUrl: null,
        sourceKey: OPENROUTER_SOURCE_KEY,
      })
    }
  }

  for (const model of regularModels) {
    const reasoningOptions = buildReasoningOptions(model)
    const optionDescriptors = mapReasoningOptionsToDescriptors(reasoningOptions)
    const matched = resolveExisting(
      model.id,
      model.canonical_slug,
      model.hugging_face_id
    )

    let targetModelKey: string
    if (matched) {
      resolution[matched.step] += 1
      targetModelKey = matched.modelKey
    } else {
      resolution.created += 1
      const { author, bareName } = splitOpenRouterId(model.id)
      const lab = mapOpenRouterAuthorToLab(author)
      ensureOrgAndProvider(lab)

      let assignedKey = bareName
      const existingAtKey = existingModelsByKey.get(bareName)
      const existingOwner = existingAtKey
        ? (
            existingAtKey.developerOrgKey ?? existingAtKey.providerKey
          )?.toLowerCase()
        : null
      const incomingClaim = claimedIncomingKey.get(bareName)

      if (existingAtKey && existingOwner && existingOwner !== lab) {
        assignedKey = `${lab}-${bareName}`
        conflicts.push({
          bareKey: bareName,
          incomingId: model.id,
          existingKey: existingAtKey.key,
          existingDeveloper: existingOwner,
          assignedKey,
          reason: `Bare model key "${bareName}" belongs to developer "${existingOwner}"; assigned "${assignedKey}" for "${model.id}".`,
        })
      } else if (incomingClaim && incomingClaim.lab !== lab) {
        assignedKey = `${lab}-${bareName}`
        conflicts.push({
          bareKey: bareName,
          incomingId: model.id,
          existingKey: incomingClaim.id,
          existingDeveloper: incomingClaim.lab,
          assignedKey,
          reason: `Bare model key "${bareName}" collides between "${incomingClaim.id}" and "${model.id}"; assigned "${assignedKey}".`,
        })
      }

      claimedIncomingKey.set(assignedKey, { id: model.id, lab })
      targetModelKey = assignedKey

      modelsToCreate.push({
        key: assignedKey,
        name: extractOpenRouterModelName(model.name),
        description: model.description,
        familyKey: null,
        developerOrgKey: lab,
        providerKey: lab,
        upstreamModelId: model.id,
        contextWindow: positiveIntOrNull(
          model.context_length ?? model.top_provider?.context_length
        ),
        maxOutputTokens: positiveIntOrNull(
          model.top_provider?.max_completion_tokens
        ),
        releasedAt: positiveUnixSecondsOrNull(model.created),
        knowledgeCutoff: model.knowledge_cutoff,
        openWeights: model.is_open_weight,
        lifecycle: 'active',
        recordClass: 'canonical',
        verificationStatus: 'ecosystem-observed',
        capabilities: mapOpenRouterCapabilities(model),
        metadata:
          reasoningOptions && reasoningOptions.length > 0
            ? { reasoningOptions }
            : null,
        sourceKey: OPENROUTER_SOURCE_KEY,
      })
    }

    resolvedByOpenRouterId.set(model.id, targetModelKey)

    providerModelsByRawId.set(model.id, {
      providerKey: OPENROUTER_PROVIDER_KEY,
      modelKey: targetModelKey,
      routeKey: null,
      routeIdentity: '',
      rawModelIdentifier: model.id,
      status: 'active',
      optionDescriptors,
      metadata: {
        pricing: model.pricing,
        canonicalSlug: model.canonical_slug,
        expirationDate: model.expiration_date,
      },
      sourceKey: OPENROUTER_SOURCE_KEY,
    })

    externalRefsById.set(model.id, {
      entityType: 'model',
      entityKey: targetModelKey,
      sourceKey: OPENROUTER_SOURCE_KEY,
      externalId: model.id,
      externalUrl: `https://openrouter.ai/${model.id}`,
    })
  }

  // :free variants become OpenRouter provider-scoped bindings (rawModelIdentifier = full ID)
  // pointing at the same base model, never standalone AiModel rows.
  for (const freeModel of freeModels) {
    const baseId = freeModel.id.slice(0, -':free'.length)
    const strippedSlug = freeModel.canonical_slug?.endsWith(':free')
      ? freeModel.canonical_slug.slice(0, -':free'.length)
      : freeModel.canonical_slug
    const targetModelKey =
      resolvedByOpenRouterId.get(baseId) ??
      resolveExisting(baseId, strippedSlug ?? null, freeModel.hugging_face_id)
        ?.modelKey ??
      null

    if (!targetModelKey) {
      skipped.freeVariantUnmatched += 1
      continue
    }

    skipped.freeVariantAliased += 1
    const reasoningOptions = buildReasoningOptions(freeModel)
    providerModelsByRawId.set(freeModel.id, {
      providerKey: OPENROUTER_PROVIDER_KEY,
      modelKey: targetModelKey,
      routeKey: null,
      routeIdentity: '',
      rawModelIdentifier: freeModel.id,
      status: 'active',
      optionDescriptors: mapReasoningOptionsToDescriptors(reasoningOptions),
      metadata: {
        pricing: freeModel.pricing,
        canonicalSlug: freeModel.canonical_slug,
        expirationDate: freeModel.expiration_date,
        variant: 'free',
      },
      sourceKey: OPENROUTER_SOURCE_KEY,
    })
  }

  // Ensure the `openrouter` provider row itself exists when we emit provider models.
  if (
    providerModelsByRawId.size > 0 &&
    !existingProviderKeys.has(OPENROUTER_PROVIDER_KEY) &&
    !providersByKey.has(OPENROUTER_PROVIDER_KEY)
  ) {
    providersByKey.set(OPENROUTER_PROVIDER_KEY, {
      key: OPENROUTER_PROVIDER_KEY,
      name: 'OpenRouter',
      organizationKey: null,
      documentationUrl: 'https://openrouter.ai/docs',
      sourceKey: OPENROUTER_SOURCE_KEY,
    })
  }

  const organizations = [...organizationsByKey.values()].sort((a, b) =>
    a.key.localeCompare(b.key)
  )
  const providers = [...providersByKey.values()].sort((a, b) =>
    a.key.localeCompare(b.key)
  )
  modelsToCreate.sort((a, b) => a.key.localeCompare(b.key))
  const externalRefs = [...externalRefsById.values()].sort((a, b) =>
    a.externalId.localeCompare(b.externalId)
  )
  const providerModels = [...providerModelsByRawId.values()].sort((a, b) =>
    a.rawModelIdentifier.localeCompare(b.rawModelIdentifier)
  )

  return {
    organizations,
    providers,
    modelsToCreate,
    externalRefs,
    providerModels,
    resolution,
    skipped,
    conflicts,
  }
}
