import { z } from 'zod'
import { canonicalReasoningEffortSchema } from './delivery-enums.js'
import {
  AI_MODEL_KEY_MAX,
  AI_HARNESS_KEY_MAX,
  AI_ROUTE_KEY_MAX,
  AI_RAW_MODEL_IDENTIFIER_MAX,
  aiRuntimeSelectionValueSchema,
  optionSourceSchema,
  optionReporterSchema,
  executionConfigurationSchema,
  resolveCanonicalReasoningEffort,
  semanticOptionKeySchema,
  type AiExecutionOption,
  type ExecutionConfiguration,
} from './ai-runtime.js'

// Pure execution-configuration snapshot builder.
//
// The catalogue describes what is true now; the snapshot describes what was
// true when one execution ran. Raw identifiers and raw option values are
// always preserved, canonical values are filled only when known, and
// provenance (explicit / defaulted / unreported / unsupported) is recorded
// per option so later readers never conflate "not supported" with "none".

export const runtimeOptionSelectionSchema = z.strictObject({
  key: z.string().trim().min(1).max(100),
  rawKey: z.string().trim().min(1).max(100).nullable().optional(),
  value: aiRuntimeSelectionValueSchema,
  requestedValue: aiRuntimeSelectionValueSchema.nullable().optional(),
  effectiveValue: aiRuntimeSelectionValueSchema.nullable().optional(),
  source: optionSourceSchema.optional(),
  reportedBy: optionReporterSchema.optional(),
})
export type RuntimeOptionSelection = z.infer<
  typeof runtimeOptionSelectionSchema
>

const optionalKey = (max: number) =>
  z.string().trim().min(1).max(max).nullable().optional()
export const runtimeSelectionInputSchema = z.strictObject({
  harnessKey: optionalKey(AI_HARNESS_KEY_MAX),
  harnessVersion: optionalKey(100),
  controllerHarnessKey: optionalKey(AI_HARNESS_KEY_MAX),
  routeKey: optionalKey(AI_ROUTE_KEY_MAX),
  rawProfile: optionalKey(100),
  modelKey: optionalKey(AI_MODEL_KEY_MAX),
  rawModelIdentifier: z
    .string()
    .min(1)
    .max(AI_RAW_MODEL_IDENTIFIER_MAX)
    .nullable()
    .optional(),
  reasoningEffort: canonicalReasoningEffortSchema.nullable().optional(),
  rawReasoningEffort: optionalKey(100),
  options: z.array(runtimeOptionSelectionSchema).max(50).nullable().optional(),
})
// Historical snapshot construction also accepts legacy canonical strings.
export type RuntimeSelectionInput = Omit<
  z.infer<typeof runtimeSelectionInputSchema>,
  'reasoningEffort'
> & { reasoningEffort?: string | null }

export const RUNTIME_ATTRIBUTION_FIELDS = [
  'harnessKey',
  'harnessVersion',
  'controllerHarnessKey',
  'modelKey',
  'rawModelIdentifier',
  'routeKey',
  'rawProfile',
  'reasoningEffort',
  'rawReasoningEffort',
] as const

/** Bound identity cannot be rewritten; a reported change creates a successor. */
export function hasBoundExecutionIdentityChange(
  previous: RuntimeSelectionInput,
  next: RuntimeSelectionInput
) {
  return RUNTIME_ATTRIBUTION_FIELDS.some(
    (key) =>
      previous[key] != null && next[key] != null && previous[key] !== next[key]
  )
}

export type EffectiveRuntimeSelection = {
  [Key in (typeof RUNTIME_ATTRIBUTION_FIELDS)[number]]: string | null
} & { options: RuntimeOptionSelection[] }

export function hasRuntimeAttributionChange(
  input: RuntimeSelectionInput & { runtime?: RuntimeSelectionInput | null }
): boolean {
  return (
    RUNTIME_ATTRIBUTION_FIELDS.some(
      (key) => input[key] !== undefined || input.runtime?.[key] !== undefined
    ) ||
    input.options !== undefined ||
    input.runtime?.options !== undefined
  )
}

export function effectiveRuntimeSelection(
  input: RuntimeSelectionInput & { runtime?: RuntimeSelectionInput | null },
  previous?: RuntimeSelectionInput
): EffectiveRuntimeSelection {
  const pick = (key: (typeof RUNTIME_ATTRIBUTION_FIELDS)[number]) =>
    input.runtime?.[key] !== undefined
      ? input.runtime[key]
      : input[key] !== undefined
        ? input[key]
        : (previous?.[key] ?? null)
  const suppliedOptions =
    input.runtime?.options !== undefined ? input.runtime.options : input.options
  const reasoningChanged =
    input.runtime?.reasoningEffort !== undefined ||
    input.runtime?.rawReasoningEffort !== undefined ||
    input.reasoningEffort !== undefined ||
    input.rawReasoningEffort !== undefined
  const options =
    suppliedOptions !== undefined
      ? (suppliedOptions ?? [])
      : reasoningChanged
        ? (previous?.options ?? []).filter(
            (option) => option.key !== 'reasoning.effort'
          )
        : (previous?.options ?? [])
  return {
    harnessKey: pick('harnessKey'),
    harnessVersion: pick('harnessVersion'),
    controllerHarnessKey: pick('controllerHarnessKey'),
    modelKey: pick('modelKey'),
    rawModelIdentifier: pick('rawModelIdentifier'),
    routeKey: pick('routeKey'),
    rawProfile: pick('rawProfile'),
    reasoningEffort: pick('reasoningEffort'),
    rawReasoningEffort: pick('rawReasoningEffort'),
    options,
  }
}

export function runtimeSelectionsFromSnapshot(
  snapshot: ExecutionConfiguration | null | undefined
): RuntimeOptionSelection[] {
  return (snapshot?.options ?? []).flatMap((option) => {
    const value = option.effectiveValue ?? option.requestedValue
    if (value === null || value === undefined) return []
    return [
      {
        key:
          option.semanticKey === 'custom'
            ? (option.rawKey ?? 'custom')
            : option.semanticKey,
        rawKey: option.rawKey,
        value,
        requestedValue: option.requestedValue,
        effectiveValue: option.effectiveValue,
        source: option.source,
        reportedBy: option.reportedBy,
      },
    ]
  })
}

export function canonicalRuntimeIntent(
  selection: RuntimeSelectionInput
): string {
  const snapshot = buildExecutionConfiguration(selection)
  snapshot.options.sort((a, b) =>
    `${a.semanticKey}:${a.rawKey ?? ''}`.localeCompare(
      `${b.semanticKey}:${b.rawKey ?? ''}`
    )
  )
  return JSON.stringify(snapshot)
}

export const executionUsageInputSchema = z.strictObject({
  inputTokens: z.number().int().nonnegative().optional(),
  cachedInputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  reasoningTokens: z.number().int().nonnegative().optional(),
  cacheWrites: z.number().int().nonnegative().optional(),
  cacheReads: z.number().int().nonnegative().optional(),
  requestCount: z.number().int().nonnegative().optional(),
  durationMs: z.number().int().nonnegative().optional(),
  reportedCost: z.number().finite().nonnegative().optional(),
  reportedCurrency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/)
    .transform((value) => value.toUpperCase())
    .optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})
export type ExecutionUsageInput = z.infer<typeof executionUsageInputSchema>

function asSemanticKey(key: string): AiExecutionOption['semanticKey'] {
  const parsed = semanticOptionKeySchema.safeParse(key)
  return parsed.success ? parsed.data : 'custom'
}

function mapSelectedOption(
  selection: RuntimeOptionSelection
): AiExecutionOption {
  const semanticKey = asSemanticKey(selection.key)
  const effective =
    selection.effectiveValue === undefined
      ? selection.value
      : selection.effectiveValue
  const canonical =
    semanticKey === 'reasoning.effort' && typeof effective === 'string'
      ? resolveCanonicalReasoningEffort(effective).canonical
      : null
  return {
    semanticKey,
    rawKey:
      selection.rawKey ?? (semanticKey === 'custom' ? selection.key : null),
    requestedValue:
      selection.requestedValue === undefined
        ? selection.value
        : selection.requestedValue,
    effectiveValue: effective,
    canonicalValue: canonical,
    source: selection.source ?? 'unreported',
    reportedBy: selection.reportedBy ?? 'harness',
  }
}

export function buildExecutionConfiguration(
  input: RuntimeSelectionInput
): ExecutionConfiguration {
  const options: AiExecutionOption[] = (input.options ?? []).map(
    mapSelectedOption
  )

  const hasReasoningOption = options.some(
    (option) => option.semanticKey === 'reasoning.effort'
  )
  if (!hasReasoningOption) {
    if (input.rawReasoningEffort != null || input.reasoningEffort != null) {
      const requested = input.rawReasoningEffort ?? input.reasoningEffort
      const canonical =
        resolveCanonicalReasoningEffort(input.reasoningEffort ?? undefined)
          .canonical ??
        resolveCanonicalReasoningEffort(input.rawReasoningEffort ?? undefined)
          .canonical
      options.push({
        semanticKey: 'reasoning.effort',
        rawKey: null,
        requestedValue: requested,
        effectiveValue: requested,
        canonicalValue: canonical,
        source: 'unreported',
        reportedBy: 'harness',
      })
    } else {
      options.push({
        semanticKey: 'reasoning.effort',
        rawKey: null,
        requestedValue: null,
        effectiveValue: null,
        canonicalValue: null,
        source: 'unreported',
        reportedBy: 'harness',
      })
    }
  }

  return executionConfigurationSchema.parse({
    model: {
      modelKey: input.modelKey ?? null,
      rawIdentifier: input.rawModelIdentifier ?? null,
    },
    harness: {
      harnessKey: input.harnessKey ?? null,
      version: input.harnessVersion ?? null,
      controllerHarnessKey: input.controllerHarnessKey ?? null,
    },
    route: {
      routeKey: input.routeKey ?? null,
      rawProfile: input.rawProfile ?? null,
    },
    options,
  })
}

// Canonical reasoning for the projected Execution column. Prefers the
// normalized value, falls back to the raw report, and returns null (with raw
// preserved by the caller) when neither maps onto the canonical scale.
export function resolveExecutionReasoningCanonical(input: {
  reasoningEffort?: string | null
  rawReasoningEffort?: string | null
}): string | null {
  return (
    resolveCanonicalReasoningEffort(input.reasoningEffort ?? undefined)
      .canonical ??
    resolveCanonicalReasoningEffort(input.rawReasoningEffort ?? undefined)
      .canonical
  )
}
