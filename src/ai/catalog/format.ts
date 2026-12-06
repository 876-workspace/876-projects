import type { AiModelPricingRule } from '@876/projects/contracts'

export const CAPABILITY_CHIPS = [
  { key: 'tools', label: 'Can use tools' },
  { key: 'reasoning', label: 'Reasoning' },
  { key: 'image-input', label: 'Image input' },
  { key: 'open-weights', label: 'Open weights' },
  { key: 'text-output', label: 'Text output' },
] as const

export type CapabilityChipKey = (typeof CAPABILITY_CHIPS)[number]['key']

const THIRTY_DAYS_SECONDS = 30 * 86_400

/**
 * Returns true only for canonical catalog model keys (single-segment slugs
 * without harness/provider slash prefixes, route colons, or whitespace).
 * Raw harness identifiers such as "opencode/deepseek-v4.1-flash-free" return false.
 */
export function isCatalogModelKey(
  key: string | null | undefined
): key is string {
  const trimmed = key?.trim()
  if (!trimmed) return false
  return !/[/:\s]/.test(trimmed)
}

export function isNewModel(
  releasedAt: number | null | undefined,
  nowSeconds: number = Math.floor(Date.now() / 1000)
): boolean {
  if (releasedAt === null || releasedAt === undefined) return false
  return (
    nowSeconds - releasedAt <= THIRTY_DAYS_SECONDS &&
    releasedAt <= nowSeconds + 86_400
  )
}

export function isDeprecatedModel(model: {
  lifecycle?: string | null
  deprecatedAt?: number | null
}): boolean {
  return (
    model.lifecycle === 'deprecated' ||
    model.lifecycle === 'retired' ||
    (model.deprecatedAt !== null && model.deprecatedAt !== undefined)
  )
}

export function formatTokenCount(tokens: number | null | undefined): string {
  if (tokens === null || tokens === undefined || !Number.isFinite(tokens))
    return '—'
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000
    const formatted = Number.isInteger(millions)
      ? String(millions)
      : millions.toFixed(1).replace(/\.0$/, '')
    return `${formatted}M`
  }
  if (tokens >= 1_000) {
    const thousands = tokens / 1_000
    const formatted = Number.isInteger(thousands)
      ? String(thousands)
      : thousands.toFixed(1).replace(/\.0$/, '')
    return `${formatted}K`
  }
  return tokens.toLocaleString('en-US')
}

export function formatUtcDate(unixSeconds: number | null | undefined): string {
  if (
    unixSeconds === null ||
    unixSeconds === undefined ||
    !Number.isFinite(unixSeconds)
  )
    return '—'
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

/**
 * Formats a decimal rate string without converting it to a floating-point
 * number. Trailing zeros beyond 2 decimal places are stripped while preserving
 * exact precision for sub-cent rates.
 */
export function formatDecimalPrice(
  rate: string | null | undefined,
  currency = 'USD'
): string {
  if (rate === null || rate === undefined) return '—'
  const trimmed = rate.trim()
  if (!trimmed) return '—'
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed)
  if (!match) return trimmed
  const whole = match[1]!.replace(/^0+(?=\d)/, '')
  const rawFrac = match[2] ?? ''
  const stripped = rawFrac.replace(/0+$/, '')
  let formatted: string
  if (stripped.length === 0) {
    formatted = whole
  } else if (stripped.length === 1) {
    formatted = `${whole}.${stripped}0`
  } else {
    formatted = `${whole}.${stripped}`
  }
  const symbol = currency === 'USD' ? '$' : `${currency} `
  return `${symbol}${formatted}`
}

export function formatInputOutputPrice(
  inputPerMillion: string | null | undefined,
  outputPerMillion: string | null | undefined,
  currency = 'USD'
): string {
  if (!inputPerMillion && !outputPerMillion) return '—'
  return `${formatDecimalPrice(inputPerMillion, currency)} / ${formatDecimalPrice(outputPerMillion, currency)}`
}

export function formatContextTierRule(
  rule: AiModelPricingRule,
  currency = 'USD'
): string | null {
  if (rule.type !== 'context' || typeof rule.above !== 'number') return null
  const threshold = formatTokenCount(rule.above)
  const input =
    rule.input !== undefined && rule.input !== null
      ? formatDecimalPrice(String(rule.input), currency)
      : null
  const output =
    rule.output !== undefined && rule.output !== null
      ? formatDecimalPrice(String(rule.output), currency)
      : null
  if (input && output) {
    return `Above ${threshold} input tokens: ${input} / ${output}`
  }
  if (input) {
    return `Above ${threshold} input tokens: ${input} input`
  }
  if (output) {
    return `Above ${threshold} input tokens: ${output} output`
  }
  return null
}

export function extractModelEfforts(metadata: unknown): string[] {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return []
  }
  const raw = (metadata as { reasoningOptions?: unknown }).reasoningOptions
  if (!Array.isArray(raw)) return []
  const efforts: string[] = []
  const seen = new Set<string>()
  const push = (value: unknown) => {
    if (typeof value !== 'string') return
    const trimmed = value.trim()
    if (!trimmed || seen.has(trimmed)) return
    seen.add(trimmed)
    efforts.push(trimmed)
  }
  for (const entry of raw) {
    if (typeof entry === 'string') {
      push(entry)
    } else if (
      entry &&
      typeof entry === 'object' &&
      (entry as { type?: unknown }).type === 'effort' &&
      Array.isArray((entry as { values?: unknown }).values)
    ) {
      for (const value of (entry as { values: unknown[] }).values) {
        push(value)
      }
    }
  }
  return efforts
}

export function extractModalities(
  capabilities: Record<string, boolean> | null | undefined
): { input: string[]; output: string[] } {
  if (!capabilities) return { input: [], output: [] }
  const input: string[] = []
  const output: string[] = []
  if (capabilities.inputText) input.push('Text')
  if (capabilities.inputImage) input.push('Image')
  if (capabilities.inputAudio) input.push('Audio')
  if (capabilities.inputVideo) input.push('Video')
  if (capabilities.inputPdf) input.push('PDF')
  if (capabilities.outputText) output.push('Text')
  if (capabilities.outputImage) output.push('Image')
  if (capabilities.outputAudio) output.push('Audio')
  if (capabilities.outputVideo) output.push('Video')
  return { input, output }
}

export function extractCapabilityLabels(
  capabilities: Record<string, boolean> | null | undefined,
  openWeights?: boolean | null
): string[] {
  const labels: string[] = []
  if (capabilities?.toolCall || capabilities?.tool_call || capabilities?.tools) {
    labels.push('Can use tools')
  }
  if (capabilities?.reasoning) {
    labels.push('Reasoning')
  }
  if (capabilities?.structuredOutput || capabilities?.structured_output) {
    labels.push('Structured output')
  }
  if (capabilities?.attachment) {
    labels.push('Attachments')
  }
  if (capabilities?.inputImage) {
    labels.push('Image input')
  }
  if (capabilities?.outputText) {
    labels.push('Text output')
  }
  if (openWeights) {
    labels.push('Open weights')
  }
  return labels
}
