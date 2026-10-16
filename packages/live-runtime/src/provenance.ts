/**
 * Commit-trailer provenance (§10.3 v1). Worker commits carry the execution
 * they were made under; the CI check re-derives coverage server-side.
 * The 876-Admission trailer is informational (state at stamp time) and is
 * never trusted — the server is the authority.
 */
export type CommitTrailers = {
  executionId: string
  /** Informational `state[:reason]` at stamp time, or null when absent. */
  admission: string | null
}

const EXECUTION_RE = /^876-Execution:\s*(\S+)\s*$/m
const ADMISSION_RE = /^876-Admission:\s*(\S+)\s*$/m

export function parseTrailers(message: string): CommitTrailers | null {
  const execution = EXECUTION_RE.exec(message)
  if (!execution?.[1]) return null
  const admission = ADMISSION_RE.exec(message)
  return {
    executionId: execution[1],
    admission: admission?.[1] ?? null,
  }
}

export function formatTrailers(
  executionId: string,
  admission: string | null
): string {
  const lines = [`876-Execution: ${executionId}`]
  if (admission) lines.push(`876-Admission: ${admission}`)
  return lines.join('\n')
}

/** Append trailers unless the message already carries an execution. */
export function stampMessage(
  message: string,
  executionId: string,
  admission: string | null
): string {
  if (parseTrailers(message)) return message
  const separator = message.endsWith('\n') ? '\n' : '\n\n'
  return `${message}${separator}${formatTrailers(executionId, admission)}\n`
}
