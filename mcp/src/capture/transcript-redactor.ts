import { redactSecretShapes } from '@876/projects/secret-shapes'

export const REDACTION_RULES_VERSION = 'v1'

const SECRET_ENVIRONMENT_NAME =
  /(TOKEN|SECRET|KEY|PASSWORD|PASS|AUTH|COOKIE|CREDENTIAL)/i
const MIN_SECRET_LENGTH = 8
const REDACTED = '[redacted]'

const SENSITIVE_FIELD_PATTERN =
  /(?:authorization|cookie|credential|password|private.?key|secret|api.?key|access.?key|refresh.?token|bearer.?token|auth.?token)/i

export function collectRuntimeSecrets(
  environment: Record<string, string | undefined> = process.env
): string[] {
  const values = new Set<string>()
  for (const [name, value] of Object.entries(environment)) {
    if (
      value &&
      value.length >= MIN_SECRET_LENGTH &&
      SECRET_ENVIRONMENT_NAME.test(name)
    )
      values.add(value)
  }
  return [...values].sort((left, right) => right.length - left.length)
}

function redactText(value: string, exactSecrets: readonly string[]): string {
  let redacted = value
  for (const secret of exactSecrets)
    redacted = redacted.split(secret).join(REDACTED)

  return redactSecretShapes(redacted)
}

function redactStructured(
  value: unknown,
  exactSecrets: readonly string[]
): unknown {
  if (typeof value === 'string') return redactText(value, exactSecrets)
  if (Array.isArray(value))
    return value.map((entry) => redactStructured(entry, exactSecrets))
  if (!value || typeof value !== 'object') return value

  const entries = Object.entries(value as Record<string, unknown>)
  const output: Record<string, unknown> = {}
  for (const [key, entry] of entries) {
    output[redactText(key, exactSecrets)] = SENSITIVE_FIELD_PATTERN.test(key)
      ? REDACTED
      : redactStructured(entry, exactSecrets)
  }
  return output
}

/** Redacts JSONL line by line and falls back to opaque text for unknown formats. */
export function redactTranscript(
  input: Uint8Array,
  exactSecrets: readonly string[] = collectRuntimeSecrets()
): Uint8Array {
  const output: string[] = []
  // Lines that are no JSON go together, because a private key spans several.
  let plain = ''
  const flush = () => {
    if (plain) output.push(redactText(plain, exactSecrets))
    plain = ''
  }
  for (const line of Buffer.from(input).toString('utf8').split(/(?<=\n)/)) {
    const newline = line.endsWith('\n') ? '\n' : ''
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      plain += line
      continue
    }
    flush()
    output.push(
      `${JSON.stringify(redactStructured(parsed, exactSecrets))}${newline}`
    )
  }
  flush()
  return Buffer.from(output.join(''), 'utf8')
}
