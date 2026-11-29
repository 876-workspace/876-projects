import { createHash } from 'node:crypto'

/**
 * M10 contract fingerprint engine. Fingerprints make reference staleness
 * objective: semantic contract changes move the fingerprint, formatting-only
 * changes do not. Every fingerprint carries an algorithm version prefix
 * (`fp1:`) so a future canonicalization change is detectable, never silent.
 */
export const FINGERPRINT_VERSION = 1

export const FINGERPRINT_TYPES = [
  'error-catalog',
  'collector-snapshot',
  'docs-source-observation',
  'docs-unit-batch',
  'error-annotation',
  'openapi-operation',
  'mcp-tool',
  'mcp-operation',
  'sdk-signature',
  'cli-command',
  'config-schema',
  'data-model',
  'event-payload',
  'workflow-transition',
] as const
export type FingerprintType = (typeof FINGERPRINT_TYPES)[number]

export type ContractFingerprint = {
  type: FingerprintType
  fingerprint: string
}

function canonicalize(value: unknown): string {
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Non-finite number.')
    return JSON.stringify(value)
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (Array.isArray(value))
    return `[${value.map((entry) => canonicalize(entry)).join(',')}]`
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    return `{${entries
      .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalize(entry)}`)
      .join(',')}}`
  }
  throw new Error(`Unfingerprintable value of type ${typeof value}.`)
}

/** Canonical JSON: sorted object keys, no whitespace, stable across runs. */
export function canonicalizeJsonContract(value: unknown): string {
  return canonicalize(value)
}

/**
 * Text normalization for signature-style contracts: line endings and
 * trailing whitespace are formatting; everything else is content.
 */
export function normalizeContractText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .trim()
}

function hash(type: FingerprintType, canonical: string): ContractFingerprint {
  const digest = createHash('sha256')
    .update(`${type}\n${canonical}`, 'utf8')
    .digest('hex')
  return { type, fingerprint: `fp${FINGERPRINT_VERSION}:${digest}` }
}

export function fingerprintJsonContract(
  type: FingerprintType,
  value: unknown
): ContractFingerprint {
  return hash(type, canonicalize(value))
}

export function fingerprintTextContract(
  type: FingerprintType,
  text: string
): ContractFingerprint {
  return hash(type, normalizeContractText(text))
}

/** Normalized OpenAPI operation object (method + path + operation). */
export function fingerprintOpenApiOperation(
  operation: Record<string, unknown>
): ContractFingerprint {
  return fingerprintJsonContract('openapi-operation', operation)
}

/** MCP tool contract: name, description, and input/output schemas. */
export function fingerprintMcpTool(tool: {
  name: string
  description?: string | null
  inputSchema?: unknown
  outputSchema?: unknown
}): ContractFingerprint {
  return fingerprintJsonContract('mcp-tool', {
    name: tool.name,
    description: tool.description ?? null,
    inputSchema: tool.inputSchema ?? null,
    outputSchema: tool.outputSchema ?? null,
  })
}

/** SDK public signature text (symbol + parameters + return type). */
export function fingerprintSdkSignature(
  signature: string
): ContractFingerprint {
  return fingerprintTextContract('sdk-signature', signature)
}

/** CLI command schema: name, arguments, options, and output contract. */
export function fingerprintCliCommand(command: {
  name: string
  description?: string | null
  args?: unknown
  options?: unknown
  output?: unknown
}): ContractFingerprint {
  return fingerprintJsonContract('cli-command', {
    name: command.name,
    description: command.description ?? null,
    args: command.args ?? null,
    options: command.options ?? null,
    output: command.output ?? null,
  })
}

/** Configuration schema: keys, types, and required/default values. */
export function fingerprintConfigSchema(
  schema: Record<string, unknown>
): ContractFingerprint {
  return fingerprintJsonContract('config-schema', schema)
}

/** Data model contract: fields, types, constraints, relationships. */
export function fingerprintDataModel(
  model: Record<string, unknown>
): ContractFingerprint {
  return fingerprintJsonContract('data-model', model)
}

/** Event or job payload contract. */
export function fingerprintEventPayload(
  payload: Record<string, unknown>
): ContractFingerprint {
  return fingerprintJsonContract('event-payload', payload)
}

/** Typed workflow transition table. */
export function fingerprintWorkflowTransitions(transitions: {
  states: string[]
  transitions: Array<{
    from: string
    to: string
    event: string
    guard?: string | null
  }>
}): ContractFingerprint {
  return fingerprintJsonContract('workflow-transition', {
    states: [...transitions.states].sort(),
    transitions: [...transitions.transitions]
      .map((transition) => ({
        from: transition.from,
        to: transition.to,
        event: transition.event,
        guard: transition.guard ?? null,
      }))
      .sort((a, b) =>
        `${a.from}${a.event}${a.to}` < `${b.from}${b.event}${b.to}` ? -1 : 1
      ),
  })
}
