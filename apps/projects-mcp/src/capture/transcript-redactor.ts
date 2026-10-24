export const REDACTION_RULES_VERSION = 'v1'

const SECRET_ENVIRONMENT_NAME =
  /(TOKEN|SECRET|KEY|PASSWORD|PASS|AUTH|COOKIE|CREDENTIAL)/i
const MIN_SECRET_LENGTH = 8
const REDACTED = '[REDACTED_SECRET]'

const PRIVATE_KEY_PATTERN =
  /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----[\s\S]*?-----END (?:[A-Z0-9]+ )*PRIVATE KEY-----/gi
const AUTHORIZATION_PATTERN =
  /((?:authorization|proxy-authorization)\s*[:=]\s*)(?:bearer|basic)\s+[^\s,"}]+/gi
const COOKIE_PATTERN = /((?:set-cookie|cookie)\s*[:=]\s*)[^\r\n,"}]+/gi
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g
const OPENAI_KEY_PATTERN = /\bsk-(?!ant-)[A-Za-z0-9_-]{20,}\b/g
const ANTHROPIC_KEY_PATTERN = /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g
const GITHUB_TOKEN_PATTERN =
  /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g
const AWS_KEY_PATTERN = /\bAKIA[A-Z0-9]{16}\b/g
const DATABASE_CREDENTIAL_PATTERN =
  /\b(postgres(?:ql)?|mysql|mongodb(?:\+srv)?):\/\/([^:/\s@]+):([^@\s]+)@/gi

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

  return redacted
    .replace(PRIVATE_KEY_PATTERN, REDACTED)
    .replace(AUTHORIZATION_PATTERN, `$1${REDACTED}`)
    .replace(COOKIE_PATTERN, `$1${REDACTED}`)
    .replace(JWT_PATTERN, REDACTED)
    .replace(ANTHROPIC_KEY_PATTERN, REDACTED)
    .replace(OPENAI_KEY_PATTERN, REDACTED)
    .replace(GITHUB_TOKEN_PATTERN, REDACTED)
    .replace(AWS_KEY_PATTERN, REDACTED)
    .replace(
      DATABASE_CREDENTIAL_PATTERN,
      (_match, scheme: string) => `${scheme}://[REDACTED]@`
    )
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
    output[key] = SENSITIVE_FIELD_PATTERN.test(key)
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
  const source = Buffer.from(input).toString('utf8')
  const lines = source.split(/(?<=\n)/)
  const output = lines.map((line) => {
    const newline = line.endsWith('\n') ? '\n' : ''
    const body = newline ? line.slice(0, -1) : line
    if (!body.trim()) return line

    try {
      const parsed: unknown = JSON.parse(body)
      return `${JSON.stringify(redactStructured(parsed, exactSecrets))}${newline}`
    } catch {
      return `${redactText(body, exactSecrets)}${newline}`
    }
  })
  return Buffer.from(redactText(output.join(''), exactSecrets), 'utf8')
}
