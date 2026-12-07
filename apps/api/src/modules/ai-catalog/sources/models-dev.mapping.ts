import { AI_BRAND_MANIFEST } from '@876/projects/shared/ai-branding/index'
import type {
  AiLifecycle,
  AiRuntimeOptionDescriptor,
} from '@876/projects/ai-runtime'
import type {
  ModelsDevCanonicalModel,
  ModelsDevCost,
  ModelsDevCostValues,
  ModelsDevLimit,
  ModelsDevOffering,
  ModelsDevReasoningOption,
  ParsedModelsDevCatalog,
} from './models-dev.js'

export const MODELS_DEV_SOURCE_KEY = 'models-dev'

export function brandKey(
  category: 'organizations' | 'providers',
  key: string
): string | null {
  const iconKey = `${category}/${key}`
  return Object.hasOwn(AI_BRAND_MANIFEST, iconKey) ? iconKey : null
}

const FAMILY_ACRONYMS = new Set(['gpt', 'glm', 'ai'])

export type MappedModelsDevOrganization = {
  key: string
  name: string
  type: 'company'
  status: 'active'
  verificationStatus: 'verified'
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
  logoKey: string | null
}

export type MappedModelsDevProvider = {
  key: string
  name: string
  organizationKey: string | null
  documentationUrl: string | null
  iconKey: string | null
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
  // Preserved on the pure mapping DTO for inspection/tests; AiProvider has no
  // `metadata` column in the current Prisma schema (reported in Phase 2).
  metadata: {
    npm: string | null
    api: string | null
    env: string[]
  }
}

export type MappedModelsDevFamily = {
  key: string
  name: string
  developerOrgKey: string
  parentKey: string | null
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
}

export type MappedModelsDevModel = {
  key: string
  name: string
  description: string | null
  familyKey: string | null
  developerOrgKey: string
  providerKey: string
  upstreamModelId: string
  iconKey: string | null
  contextWindow: number | null
  maxOutputTokens: number | null
  releasedAt: bigint | null
  lastUpdatedAt: bigint | null
  knowledgeCutoff: string | null
  openWeights: boolean | null
  lifecycle: AiLifecycle
  recordClass: 'canonical'
  verificationStatus: 'verified'
  capabilities: Record<string, boolean>
  metadata: {
    reasoningOptions?: ModelsDevReasoningOption[]
  } | null
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
}

export type MappedModelsDevExternalRef = {
  entityType: 'model'
  entityKey: string
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
  externalId: string
  externalUrl: string
}

export type MappedModelsDevProviderModel = {
  providerKey: string
  modelKey: string
  routeKey: null
  routeIdentity: ''
  rawModelIdentifier: string
  status: 'active' | 'deprecated'
  optionDescriptors: AiRuntimeOptionDescriptor[]
  metadata: {
    cost: ModelsDevCost | null
    fastCost: ModelsDevCostValues | null
    limit: ModelsDevLimit | null
    status: string | null
  }
  sourceKey: typeof MODELS_DEV_SOURCE_KEY
}

export type ModelsDevMappingConflict = {
  bareKey: string
  incomingId: string
  existingKey: string
  existingDeveloper: string
  assignedKey: string
  reason: string
}

export type ExistingModelIdentity = {
  key: string
  developerOrgKey: string | null
  providerKey: string
}

export type MappedModelsDevCatalog = {
  organizations: MappedModelsDevOrganization[]
  providers: MappedModelsDevProvider[]
  families: MappedModelsDevFamily[]
  models: MappedModelsDevModel[]
  externalRefs: MappedModelsDevExternalRef[]
  providerModels: MappedModelsDevProviderModel[]
  conflicts: ModelsDevMappingConflict[]
  unmatchedOfferings: number
}

function formatSlugToken(token: string): string {
  if (!token) return ''
  const lower = token.toLowerCase()
  if (FAMILY_ACRONYMS.has(lower)) return lower.toUpperCase()
  return lower.charAt(0).toUpperCase() + lower.slice(1)
}

export function formatTitleCaseSlug(slug: string): string {
  return slug
    .split('-')
    .filter((part) => part.length > 0)
    .map(formatSlugToken)
    .join(' ')
}

export function formatFamilyName(
  familyKey: string,
  parentName?: string | null
): string {
  if (parentName) {
    const dash = familyKey.indexOf('-')
    if (dash > 0 && dash < familyKey.length - 1) {
      const remainder = formatTitleCaseSlug(familyKey.slice(dash + 1))
      if (remainder) return `${parentName} ${remainder}`
    }
  }
  return formatTitleCaseSlug(familyKey)
}

export function parseModelsDevDateToUnixSeconds(
  value: string | undefined
): bigint | null {
  if (!value) return null
  const trimmed = value.trim()
  const full = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed)
  if (full) {
    const year = Number(full[1])
    const month = Number(full[2])
    const day = Number(full[3])
    const ms = Date.UTC(year, month - 1, day)
    const check = new Date(ms)
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    )
      return null
    return BigInt(Math.floor(ms / 1000))
  }
  const monthOnly = /^(\d{4})-(\d{2})$/.exec(trimmed)
  if (monthOnly) {
    const year = Number(monthOnly[1])
    const month = Number(monthOnly[2])
    if (month < 1 || month > 12) return null
    return BigInt(Math.floor(Date.UTC(year, month - 1, 1) / 1000))
  }
  return null
}

export function mapModelsDevLifecycle(status: string | undefined): AiLifecycle {
  if (status === 'deprecated') return 'deprecated'
  if (status === 'beta' || status === 'alpha') return 'preview'
  return 'active'
}

export function mapModelsDevCapabilities(
  model: ModelsDevCanonicalModel,
  firstPartyOffering?: ModelsDevOffering
): Record<string, boolean> {
  const input = new Set(model.modalities?.input ?? [])
  const output = new Set(model.modalities?.output ?? [])
  return {
    toolCall: Boolean(model.tool_call),
    reasoning: Boolean(model.reasoning),
    attachment: Boolean(model.attachment),
    structuredOutput: Boolean(
      model.structured_output ?? firstPartyOffering?.structured_output ?? false
    ),
    temperature: Boolean(model.temperature ?? false),
    inputText: input.has('text'),
    inputImage: input.has('image'),
    inputAudio: input.has('audio'),
    inputVideo: input.has('video'),
    inputPdf: input.has('pdf'),
    outputText: output.has('text'),
    outputImage: output.has('image'),
    outputAudio: output.has('audio'),
    outputVideo: output.has('video'),
  }
}

export function mapReasoningOptionsToDescriptors(
  options: ModelsDevReasoningOption[] | undefined
): AiRuntimeOptionDescriptor[] {
  if (!options || options.length === 0) return []
  const descriptors: AiRuntimeOptionDescriptor[] = []
  for (const entry of options) {
    if (entry.type === 'effort' && 'values' in entry) {
      const values = entry.values.filter(
        (value): value is string =>
          typeof value === 'string' && value.trim().length > 0
      )
      if (values.length > 0) {
        descriptors.push({
          semanticKey: 'reasoning.effort',
          rawKey: 'reasoning_effort',
          label: 'Reasoning effort',
          type: 'select',
          options: values,
        })
      }
    } else if (entry.type === 'toggle') {
      descriptors.push({
        semanticKey: 'reasoning.enabled',
        rawKey: 'reasoning',
        label: 'Reasoning',
        type: 'boolean',
      })
    } else if (entry.type === 'budget_tokens') {
      const min =
        'min' in entry && typeof entry.min === 'number'
          ? Math.trunc(entry.min)
          : null
      const max =
        'max' in entry && typeof entry.max === 'number'
          ? Math.trunc(entry.max)
          : null
      descriptors.push({
        semanticKey: 'reasoning.token-budget',
        rawKey: 'budget_tokens',
        label: 'Reasoning token budget',
        type: 'integer',
        min,
        max,
        unit: 'tokens',
      })
    }
  }
  return descriptors
}

function positiveIntOrNull(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    return null
  return Math.trunc(value)
}

function splitCanonicalId(id: string): { lab: string; bareName: string } {
  const slash = id.indexOf('/')
  return {
    lab: id.slice(0, slash),
    bareName: id.slice(slash + 1),
  }
}

export function deriveModelFamilies(
  entries: readonly { lab: string; familyKey: string }[]
): MappedModelsDevFamily[] {
  const familiesByLab = new Map<string, Set<string>>()
  for (const { lab, familyKey } of entries) {
    let set = familiesByLab.get(lab)
    if (!set) {
      set = new Set<string>()
      familiesByLab.set(lab, set)
    }
    set.add(familyKey)
  }

  const mapped = new Map<string, MappedModelsDevFamily>()

  for (const lab of [...familiesByLab.keys()].sort()) {
    const labFamilies = familiesByLab.get(lab)!
    const prefixCounts = new Map<string, number>()
    for (const familyKey of labFamilies) {
      const dash = familyKey.indexOf('-')
      if (dash > 0) {
        const prefix = familyKey.slice(0, dash)
        prefixCounts.set(prefix, (prefixCounts.get(prefix) ?? 0) + 1)
      }
    }

    const derivedParents = new Map<string, string>()
    for (const familyKey of [...labFamilies].sort()) {
      const dash = familyKey.indexOf('-')
      if (dash > 0) {
        const prefix = familyKey.slice(0, dash)
        const qualifies =
          labFamilies.has(prefix) || (prefixCounts.get(prefix) ?? 0) >= 2
        if (qualifies) {
          const existingParent = mapped.get(prefix)
          if (!existingParent || existingParent.developerOrgKey === lab) {
            derivedParents.set(familyKey, prefix)
            if (!existingParent) {
              mapped.set(prefix, {
                key: prefix,
                name: formatFamilyName(prefix),
                developerOrgKey: lab,
                parentKey: null,
                sourceKey: MODELS_DEV_SOURCE_KEY,
              })
            }
          }
        }
      }
    }

    for (const familyKey of [...labFamilies].sort()) {
      if (mapped.has(familyKey)) continue
      const parentKey = derivedParents.get(familyKey) ?? null
      const parentName = parentKey ? mapped.get(parentKey)?.name : null
      mapped.set(familyKey, {
        key: familyKey,
        name: formatFamilyName(familyKey, parentName),
        developerOrgKey: lab,
        parentKey,
        sourceKey: MODELS_DEV_SOURCE_KEY,
      })
    }
  }

  return [...mapped.values()].sort((a, b) => {
    const aChild = a.parentKey === null ? 0 : 1
    const bChild = b.parentKey === null ? 0 : 1
    if (aChild !== bChild) return aChild - bChild
    return a.key.localeCompare(b.key)
  })
}

export function mapModelsDevCatalog(
  parsed: ParsedModelsDevCatalog,
  options?: {
    existingModelsByKey?: ReadonlyMap<string, ExistingModelIdentity>
  }
): MappedModelsDevCatalog {
  const existingModelsByKey = options?.existingModelsByKey ?? new Map()
  const canonicalIds = Object.keys(parsed.models).sort()

  const labs = new Set<string>()
  const familyInputs: { lab: string; familyKey: string }[] = []
  for (const canonicalId of canonicalIds) {
    const model = parsed.models[canonicalId]!
    const { lab } = splitCanonicalId(canonicalId)
    labs.add(lab)
    if (model.family) familyInputs.push({ lab, familyKey: model.family })
  }

  // 1. Developers (AiOrganization)
  const organizations: MappedModelsDevOrganization[] = [...labs]
    .sort()
    .map((lab) => {
      const matchingProvider = parsed.providers[lab]
      const name = matchingProvider?.name?.trim()
        ? matchingProvider.name.trim()
        : formatTitleCaseSlug(lab)
      return {
        key: lab,
        name,
        type: 'company',
        status: 'active',
        verificationStatus: 'verified',
        logoKey: brandKey('organizations', lab),
        sourceKey: MODELS_DEV_SOURCE_KEY,
      }
    })
  const orgByKey = new Map(organizations.map((org) => [org.key, org]))

  // 2. Providers (AiProvider) — upstream providers + minimal provider rows for
  // labs without an upstream provider entry.
  const providerMap = new Map<string, MappedModelsDevProvider>()
  for (const providerId of Object.keys(parsed.providers).sort()) {
    const provider = parsed.providers[providerId]!
    providerMap.set(providerId, {
      key: provider.id,
      name: provider.name,
      organizationKey: labs.has(provider.id) ? provider.id : null,
      documentationUrl: provider.doc?.trim() ? provider.doc.trim() : null,
      iconKey: brandKey('providers', provider.id),
      sourceKey: MODELS_DEV_SOURCE_KEY,
      metadata: {
        npm: provider.npm ?? null,
        api: provider.api ?? null,
        env: [...provider.env],
      },
    })
  }
  for (const lab of [...labs].sort()) {
    if (!providerMap.has(lab)) {
      providerMap.set(lab, {
        key: lab,
        name: orgByKey.get(lab)?.name ?? formatTitleCaseSlug(lab),
        organizationKey: lab,
        documentationUrl: null,
        iconKey: brandKey('providers', lab),
        sourceKey: MODELS_DEV_SOURCE_KEY,
        metadata: { npm: null, api: null, env: [] },
      })
    }
  }
  const providers = [...providerMap.values()].sort((a, b) =>
    a.key.localeCompare(b.key)
  )

  // 3. Families (AiModelFamily), parents first.
  const families = deriveModelFamilies(familyInputs)

  // 4. Canonical model key assignment with D03 cross-developer collision handling.
  const conflicts: ModelsDevMappingConflict[] = []
  const canonicalIdToModelKey = new Map<string, string>()
  const claimedIncomingKey = new Map<
    string,
    { canonicalId: string; lab: string }
  >()

  for (const canonicalId of canonicalIds) {
    const { lab, bareName } = splitCanonicalId(canonicalId)
    let assignedKey = bareName

    const existing = existingModelsByKey.get(bareName)
    const existingOwner = existing
      ? (existing.developerOrgKey ?? existing.providerKey)
      : null
    const incomingClaim = claimedIncomingKey.get(bareName)

    if (existing && existingOwner && existingOwner !== lab) {
      assignedKey = `${lab}-${bareName}`
      conflicts.push({
        bareKey: bareName,
        incomingId: canonicalId,
        existingKey: existing.key,
        existingDeveloper: existingOwner,
        assignedKey,
        reason: `Bare model key "${bareName}" belongs to developer "${existingOwner}"; assigned "${assignedKey}" for "${canonicalId}".`,
      })
    } else if (incomingClaim && incomingClaim.lab !== lab) {
      assignedKey = `${lab}-${bareName}`
      conflicts.push({
        bareKey: bareName,
        incomingId: canonicalId,
        existingKey: incomingClaim.canonicalId,
        existingDeveloper: incomingClaim.lab,
        assignedKey,
        reason: `Bare model key "${bareName}" collides between "${incomingClaim.canonicalId}" and "${canonicalId}"; assigned "${assignedKey}".`,
      })
    }

    claimedIncomingKey.set(assignedKey, { canonicalId, lab })
    canonicalIdToModelKey.set(canonicalId, assignedKey)
  }

  // 5. Resolve offerings (AiProviderModel) and collect first-party / reasoning
  // metadata for canonical models.
  const firstPartyOfferings = new Map<string, ModelsDevOffering>()
  const fallbackReasoningOptions = new Map<string, ModelsDevReasoningOption[]>()
  const providerModelsByIdentity = new Map<
    string,
    MappedModelsDevProviderModel
  >()
  let unmatchedOfferings = 0

  for (const providerId of Object.keys(parsed.providers).sort()) {
    const provider = parsed.providers[providerId]!
    for (const offeringKey of Object.keys(provider.models).sort()) {
      const offering = provider.models[offeringKey]!
      let resolvedCanonicalId: string | null = null
      if (offering.canonical_model_id) {
        if (canonicalIdToModelKey.has(offering.canonical_model_id)) {
          resolvedCanonicalId = offering.canonical_model_id
        }
      } else {
        const firstPartyCandidate = `${providerId}/${offering.id}`
        if (canonicalIdToModelKey.has(firstPartyCandidate)) {
          resolvedCanonicalId = firstPartyCandidate
        }
      }

      if (!resolvedCanonicalId) {
        unmatchedOfferings += 1
        continue
      }

      const modelKey = canonicalIdToModelKey.get(resolvedCanonicalId)!
      const { lab, bareName } = splitCanonicalId(resolvedCanonicalId)
      if (
        providerId === lab &&
        (offering.id === bareName ||
          !firstPartyOfferings.has(resolvedCanonicalId))
      ) {
        firstPartyOfferings.set(resolvedCanonicalId, offering)
      }
      if (
        offering.reasoning_options &&
        offering.reasoning_options.length > 0 &&
        !fallbackReasoningOptions.has(resolvedCanonicalId)
      ) {
        fallbackReasoningOptions.set(
          resolvedCanonicalId,
          offering.reasoning_options
        )
      }

      const identityKey = `${providerId}\0${offering.id}`
      providerModelsByIdentity.set(identityKey, {
        providerKey: providerId,
        modelKey,
        routeKey: null,
        routeIdentity: '',
        rawModelIdentifier: offering.id,
        status: offering.status === 'deprecated' ? 'deprecated' : 'active',
        optionDescriptors: mapReasoningOptionsToDescriptors(
          offering.reasoning_options
        ),
        metadata: {
          cost: offering.cost ?? null,
          fastCost: offering.fast_cost ?? null,
          limit: offering.limit ?? null,
          status: offering.status ?? null,
        },
        sourceKey: MODELS_DEV_SOURCE_KEY,
      })
    }
  }

  const providerModels = [...providerModelsByIdentity.values()].sort((a, b) => {
    const byProvider = a.providerKey.localeCompare(b.providerKey)
    if (byProvider !== 0) return byProvider
    return a.rawModelIdentifier.localeCompare(b.rawModelIdentifier)
  })

  // 6. Models (AiModel) & external references (AiCatalogExternalRef)
  const models: MappedModelsDevModel[] = []
  const externalRefs: MappedModelsDevExternalRef[] = []

  for (const canonicalId of canonicalIds) {
    const raw = parsed.models[canonicalId]!
    const { lab } = splitCanonicalId(canonicalId)
    const modelKey = canonicalIdToModelKey.get(canonicalId)!
    const firstParty = firstPartyOfferings.get(canonicalId)
    const reasoningOptions =
      raw.reasoning_options ??
      firstParty?.reasoning_options ??
      fallbackReasoningOptions.get(canonicalId)

    models.push({
      key: modelKey,
      name: raw.name,
      description: raw.description?.trim() ? raw.description.trim() : null,
      familyKey: raw.family ?? null,
      developerOrgKey: lab,
      providerKey: lab,
      upstreamModelId: canonicalId,
      iconKey: orgByKey.get(lab)?.logoKey ?? null,
      contextWindow: positiveIntOrNull(raw.limit?.context),
      maxOutputTokens: positiveIntOrNull(raw.limit?.output),
      releasedAt: parseModelsDevDateToUnixSeconds(raw.release_date),
      lastUpdatedAt: parseModelsDevDateToUnixSeconds(raw.last_updated),
      knowledgeCutoff: raw.knowledge?.trim() ? raw.knowledge.trim() : null,
      openWeights: raw.open_weights ?? null,
      lifecycle: mapModelsDevLifecycle(raw.status ?? firstParty?.status),
      recordClass: 'canonical',
      verificationStatus: 'verified',
      capabilities: mapModelsDevCapabilities(raw, firstParty),
      metadata:
        reasoningOptions && reasoningOptions.length > 0
          ? { reasoningOptions }
          : null,
      sourceKey: MODELS_DEV_SOURCE_KEY,
    })

    externalRefs.push({
      entityType: 'model',
      entityKey: modelKey,
      sourceKey: MODELS_DEV_SOURCE_KEY,
      externalId: canonicalId,
      externalUrl: `https://models.dev/models/${canonicalId}`,
    })
  }

  models.sort((a, b) => a.key.localeCompare(b.key))
  externalRefs.sort((a, b) => a.externalId.localeCompare(b.externalId))

  return {
    organizations,
    providers,
    families,
    models,
    externalRefs,
    providerModels,
    conflicts,
    unmatchedOfferings,
  }
}
