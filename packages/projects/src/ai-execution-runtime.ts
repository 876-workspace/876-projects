import {
  executionConfigurationSchema,
  resolveCanonicalReasoningEffort,
  semanticOptionKeySchema,
  type AiExecutionOption,
  type ExecutionConfiguration,
} from './ai-runtime'

// Pure execution-configuration snapshot builder.
//
// The catalogue describes what is true now; the snapshot describes what was
// true when one execution ran. Raw identifiers and raw option values are
// always preserved, canonical values are filled only when known, and
// provenance (explicit / defaulted / unreported / unsupported) is recorded
// per option so later readers never conflate "not supported" with "none".

export type RuntimeOptionSelection = {
  key: string
  rawKey?: string | null
  value: string
}

export type RuntimeSelectionInput = {
  harnessKey?: string | null
  harnessVersion?: string | null
  controllerHarnessKey?: string | null
  routeKey?: string | null
  rawProfile?: string | null
  modelKey?: string | null
  rawModelIdentifier?: string | null
  reasoningEffort?: string | null
  rawReasoningEffort?: string | null
  options?: RuntimeOptionSelection[] | null
}

function asSemanticKey(key: string): AiExecutionOption['semanticKey'] {
  const parsed = semanticOptionKeySchema.safeParse(key)
  return parsed.success ? parsed.data : 'custom'
}

function mapSelectedOption(
  selection: RuntimeOptionSelection
): AiExecutionOption {
  const semanticKey = asSemanticKey(selection.key)
  const canonical =
    semanticKey === 'reasoning.effort'
      ? resolveCanonicalReasoningEffort(selection.value).canonical
      : null
  return {
    semanticKey,
    rawKey:
      selection.rawKey ?? (semanticKey === 'custom' ? selection.key : null),
    requestedValue: selection.value,
    effectiveValue: selection.value,
    canonicalValue: canonical,
    source: 'explicit',
    reportedBy: 'harness',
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
        source:
          input.rawReasoningEffort != null ? 'explicit' : 'harness-default',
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

// Canonical reasoning for the projected AgentExecution column. Prefers the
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
