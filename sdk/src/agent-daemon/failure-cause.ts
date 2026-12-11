/** Why a worker's harness refused or failed, read from its last error output. */
export type FailureCauseKind =
  | 'billing'
  | 'root'
  | 'quota'
  | 'auth'
  | 'unknown'

export type FailureCause = {
  kind: FailureCauseKind
  /** One line naming the cause. */
  text: string
}

export const FAILURE_TAIL_LINES = 5
export const FAILURE_TAIL_CHARS = 500

const KNOWN: ReadonlyArray<{
  pattern: RegExp
  kind: Exclude<FailureCauseKind, 'unknown'>
  text: string
}> = [
  {
    pattern: /payment is past due|subscription .*past due/i,
    kind: 'billing',
    text: 'Account subscription refused (billing)',
  },
  {
    pattern: /cannot be used with root\/sudo/i,
    kind: 'root',
    text: 'Root launch refused (set rootSandbox)',
  },
  {
    pattern:
      /usage limit|rate[ -]?limit|quota|out of (?:credits|usage)|too many requests|\b429\b/i,
    kind: 'quota',
    text: 'Out of quota',
  },
  {
    pattern:
      /not logged in|please (?:log ?in|run .*login)|invalid api key|authentication (?:failed|error|required)|unauthori[sz]ed|\b401\b/i,
    kind: 'auth',
    text: 'Account not signed in (authentication)',
  },
]

const nonEmptyLines = (output: string) =>
  output
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

/** The last few non-empty lines of a harness's output, at most 500 characters. */
export function lastErrorLines(output: string): string {
  const lines = nonEmptyLines(output).slice(-FAILURE_TAIL_LINES).join('\n')
  return lines.length > FAILURE_TAIL_CHARS
    ? lines.slice(lines.length - FAILURE_TAIL_CHARS)
    : lines
}

/**
 * Names the cause of a failed worker from its last output lines. Known
 * patterns give a plain cause; otherwise the last non-empty line is used.
 */
export function describeFailureCause(output: string | null): FailureCause {
  const lines = nonEmptyLines(output ?? '')
  const tail = lastErrorLines(output ?? '')
  for (const known of KNOWN) {
    if (known.pattern.test(tail))
      return { kind: known.kind, text: known.text }
  }
  const last = lines.at(-1)
  return {
    kind: 'unknown',
    text: last ? last.slice(0, 160) : 'unknown',
  }
}

/** Billing and authentication refusals are fixed on the account, not by re-delegating. */
export const isAccountRefusal = (kind: FailureCauseKind) =>
  kind === 'billing' || kind === 'auth'
