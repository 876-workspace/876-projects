import {
  describeFailureCause,
  formatDuration,
  lastErrorLines,
  type FailureCause,
} from '@876/projects/agent-daemon'
import { AGENT_ACTIVITY_MAX_CHARS } from '@876/projects/agent-activity'
import type { CreateExecutionReportInput } from '@876/projects'

import { resultFailureText } from '../end-reason.js'
import type { Changes, ScopeCheck } from './baseline.js'
import type { ExitClassification } from './classify.js'
import { formatLeftoverProcessesNote } from './notices.js'
import type { ExitRecord } from './state.js'
import { redactSecrets } from './redact.js'
import { ROOT_REFUSAL_PATTERN } from './root-sandbox.js'

const OUTPUT_TAIL_LINES = 20

export type RecoveryInput = {
  executionId: string
  classification: ExitClassification
  exit: ExitRecord
  /** Name of the harness, for the "not logged in" next action. */
  harness: string
  durationMs: number
  lastActivity: { text: string; time: string } | null
  /** Null outside a git work tree. */
  changes: Changes | null
  scope: ScopeCheck
  sharedTree: boolean
  /** Null when 876 did not start the process and so captured no output. */
  outputTail: string | null
  /** What the worker wrote to its report file before it ended, if anything. */
  writtenReport?: string | null
  /** Distinguishes quota exits when startup retries reuse the Execution. */
  quotaAttempt?: number
  /** The worker never got going: its stderr tail and command are reported. */
  startupFailure?: boolean
  /** The command 876 launched; secrets are redacted before it is shown. */
  launchCommand?: readonly string[] | null
}

/** Carry the executable and flag names, never prompts or arbitrary argument values. */
export function formatLaunchCommand(command: readonly string[]): string {
  const [binary, ...args] = command
  return [redactSecrets(binary ?? '').split(/[\\/]/).at(-1),
    ...args.map((arg) => /^--[a-z][a-z0-9-]*(?:=.*)?$/i.test(arg)
      ? arg.includes('=') ? `${arg.split('=')[0]}=[argument omitted]` : arg
      : '[argument omitted]'),
  ].filter(Boolean).join(' ')
}

/** The sentence inside a provider's error body that a tool passed on as text. */
function unwrapErrorMessage(message: string): string {
  if (!message.trimStart().startsWith('{')) return message
  try {
    const body = JSON.parse(message) as {
      detail?: unknown
      message?: unknown
      error?: { message?: unknown } | null
    }
    const inner = [body.detail, body.error?.message, body.message].find(
      (value): value is string =>
        typeof value === 'string' && value.trim() !== ''
    )
    return inner ? unwrapErrorMessage(inner) : message
  } catch {
    return message
  }
}

/** Prefer a recognized terminal error envelope over unrelated trailing metadata. */
export function finalHarnessFailure(output: string | null): string | null {
  let result: string | null = null
  for (const line of output?.split(/\r?\n/u) ?? []) {
    if (!line.trimStart().startsWith('{')) continue
    try {
      const event = JSON.parse(line) as {
        event?: string; type?: string; is_error?: boolean; result?: unknown; message?: unknown;
        error?: { message?: unknown }; errors?: unknown;
      } & Record<string, unknown>
      const message = event.event === 'result'
        ? resultFailureText(event)
        : event.type === 'result' && event.is_error === true
          ? typeof event.result === 'string' && event.result.trim()
            ? event.result
            : Array.isArray(event.errors) ? event.errors.filter((error) => typeof error === 'string').join('; ') : null
          : event.type === 'turn.failed' || event.type === 'error'
            ? event.error?.message ?? event.message : null
      if (typeof message === 'string' && message.trim())
        result = redactSecrets(unwrapErrorMessage(message)).replace(/\s+/g, ' ').trim().slice(0, 500)
    } catch {
      // Plain stderr and partial JSON lines still appear in the bounded tail.
    }
  }
  return result
}

/** The tool's own last words: its structured error, else its last plain line. */
export function lastToolMessage(output: string | null): string | null {
  const terminal = finalHarnessFailure(output)
  if (terminal) return terminal
  const plain = (output ?? '')
    .split(/\r?\n/u)
    .filter((line) => line.trim() && !isJson(line))
    .join('\n')
  const lines = redactSecrets(plain).split('\n')
  // A line that only begins like JSON is the rest of a long one, or was cut off.
  const last = (
    lines.filter((line) => !line.trimStart().startsWith('{')).at(-1) ??
    lines.at(-1)
  )?.trim()
  if (!last) return null
  if (last.length <= MAX_LINE_CHARS) return last
  // The cause stands at the end of such a line, and only this much is stored.
  return last.slice(-AGENT_ACTIVITY_MAX_CHARS + 1).replace(/^\S*\s+/, '')
}

const MAX_LINE_CHARS = 300

function isJson(line: string): boolean {
  if (!line.trimStart().startsWith('{')) return false
  try {
    JSON.parse(line)
    return true
  } catch {
    return false
  }
}

/** Limit early streamed failures to diagnostics, leaving ordinary output local. */
export function earlyHarnessError(output: string | null): string | null {
  const terminal = finalHarnessFailure(output)
  if (terminal) return lastErrorLines(terminal)
  const errors = (output ?? '').split(/\r?\n/u).filter((line) =>
    !line.trimStart().startsWith('{') && /\b(error|failed|failure|fatal)\b/i.test(line)
  ).join('\n')
  return lastErrorLines(redactSecrets(errors)) || null
}

const asDiagnosticBlock = (text: string) => text.split(/\r?\n/u).map((line) => `    ${line}`).join('\n')

const refusedAsRoot = (input: RecoveryInput) =>
  Boolean(input.outputTail && ROOT_REFUSAL_PATTERN.test(input.outputTail))

/** The most of a worker's written report a recovery report carries. */
export const WRITTEN_REPORT_CHARS = 12_000

/** The cause named by the harness's last error lines, secrets redacted. */
export function outputCause(input: RecoveryInput): FailureCause {
  const terminal = finalHarnessFailure(input.outputTail)
  const tail = input.outputTail ? redactSecrets(input.outputTail) : null
  return describeFailureCause(terminal ? `${tail ?? ''}\n${terminal}` : tail)
}

const withLastError = (base: string, cause: FailureCause) =>
  cause.kind === 'unknown' && cause.text === 'unknown'
    ? base
    : `${base}: ${cause.text}`

/** The `{causeText}` of the guidance, from the classified end reason. */
export function causeText(input: RecoveryInput): string {
  const { endReason, modelError } = input.classification
  const endDetail = input.classification.endDetail ? redactSecrets(input.classification.endDetail) : null
  const { exit } = input
  const fromOutput = outputCause(input)
  if (fromOutput.kind === 'billing' || fromOutput.kind === 'root')
    return fromOutput.text
  if (modelError) {
    return endDetail
      ? `model error (${endDetail})`
      : 'model rejected by harness'
  }
  switch (endReason) {
    case 'usage-limit':
      return 'quota reached'
    case 'auth':
      return 'not logged in'
    case 'max-runtime':
      return `stopped at maxRuntimeMs after ${formatDuration(input.durationMs)}`
    case 'canceled':
      return 'cancelled'
    case 'lost':
      return endDetail ?? 'ended without an observed exit status'
    case 'no-work':
      return 'did no work: exited without a session, activity, changes or a report'
    case 'crashed':
      return exit.signal
        ? `crashed (${exit.signal})`
        : withLastError(`exited with code ${exit.code}`, fromOutput)
    default:
      return exit.known && exit.code
        ? withLastError(`exited with code ${exit.code}`, fromOutput)
        : 'exited'
  }
}

export const CLEAN_EXIT_NOTICE =
  'The worker exited with code 0 without a report. Review the working tree.'

function nextAction(input: RecoveryInput, hasChanges: boolean): string {
  const { classification } = input
  const fromOutput = outputCause(input)
  if (fromOutput.kind === 'billing')
    return `${fromOutput.text}. Fix the ${input.harness} account (settle billing or change plan); do not re-delegate this Brief to it until then, because it will fail the same way.`
  if (refusedAsRoot(input))
    return `Claude Code refused to launch as root. Use an enrolled non-root worker or ask your administrator to verify a properly isolated ${input.harness} route before retrying.`
  if (classification.modelError)
    return `Choose a model ${input.harness} supports (${classification.endDetail ? redactSecrets(classification.endDetail) : 'model rejected by harness'}) and re-delegate the same Brief.`
  if (classification.endReason === 'usage-limit')
    return 'Wait until the quota resets for this route, or delegate the same Brief without a target to use the next healthy route.'
  if (classification.endReason === 'auth')
    return `Fix the ${input.harness} account: sign it in again for this route, and do not re-delegate until it is signed in. Then re-delegate the same Brief.`
  if (classification.endReason === 'no-work')
    return `The worker exited without reaching 876, changing files or filing a report. Read the output above to see why ${input.harness} did nothing, then re-delegate the same Brief.`
  if (classification.runtimeStatus === 'startup_failed')
    return `Fix the environment (${classification.endDetail ? redactSecrets(classification.endDetail) : causeText(input)}) and re-delegate the same Brief.`
  if (classification.endReason === 'max-runtime')
    return 'Re-delegate the same Brief with a continuationNote naming what is left; raise maxRuntimeMs if the work needs longer.'
  if (classification.endReason === 'canceled')
    return 'The worker was cancelled. Re-delegate the same Brief if the work is still wanted.'
  if (classification.endReason === 'crashed')
    return `The worker crashed (${input.exit.signal ?? `exit code ${input.exit.code}`}). Review the partial changes, then re-delegate the same Brief with a continuationNote.`
  if (classification.endReason === 'lost')
    return `876 could not observe the end of this worker. Inspect the working tree, then restart with eight76 restart --execution ${input.executionId}.`
  return hasChanges
    ? 'Review the diff above, then accept it after your own verification, finish it yourself, or re-delegate the same Brief with a continuationNote naming what is left.'
    : 'Nothing was changed. Re-delegate the same Brief, on another route or with a clearer Brief.'
}

const list = (paths: string[]) => (paths.length ? paths.join(', ') : 'none')

/** The synthetic report for a worker that ended without filing one. */
export function buildRecoveryReport(
  input: RecoveryInput
): CreateExecutionReportInput {
  const cause = causeText(input)
  const cleanExit =
    input.classification.endReason === 'exited-without-report' &&
    input.exit.known &&
    input.exit.code === 0
  const finalFailure = finalHarnessFailure(input.outputTail)
  const changed = input.changes?.paths ?? []
  const flagged = new Set([
    ...input.scope.outsideScope,
    ...input.scope.forbidden,
  ])
  const exitLine = input.exit.known
    ? input.exit.signal
      ? `signal ${input.exit.signal}`
      : `exit code ${input.exit.code}`
    : input.outputTail === null
      ? 'unknown (876 did not start this process)'
      : 'unknown (876 did not observe an exit status)'
  const tail =
    input.outputTail === null
      ? 'No output was captured (876 did not start this process).'
      : redactSecrets(input.outputTail)
          .split(/\r?\n/)
          .filter((line) => line.trim())
          .slice(-OUTPUT_TAIL_LINES)
          .join('\n') || 'No output was captured.'
  const body = [
    "This report was written by 876 because the worker ended without filing one. It records what 876 observed; it is not the worker's account.",
    '',
    '## Exit',
    `- Cause: ${cause}`,
    `- Exit: ${exitLine}`,
    `- Duration: ${formatDuration(input.durationMs)}`,
    `- Last activity: ${input.lastActivity ? `${redactSecrets(input.lastActivity.text)} (${input.lastActivity.time})` : 'none recorded'}`,
    ...(input.exit.leftoverProcessesStopped?.length
      ? [
          `- Leftover processes stopped: ${formatLeftoverProcessesNote(input.exit.leftoverProcessesStopped)}`,
        ]
      : []),
    '',
    '## Changes',
    changed.length
      ? input.changes?.diffStat || changed.join('\n')
      : input.changes
        ? 'No changes in the working tree since the worker started.'
        : 'Not observed. Look at the working tree.',
    ...(input.changes
      ? ['Changes that existed before the worker started are excluded.']
      : []),
    '',
    '## Scope',
    `- Inside scope: ${input.scope.inScope.length} paths`,
    `- Outside scopePaths: ${list(input.scope.outsideScope)}`,
    `- Forbidden paths changed: ${list(input.scope.forbidden)}`,
    ...(input.sharedTree
      ? [
          'Other workers were active in the same working tree, so some of these changes may be theirs.',
        ]
      : []),
    '',
    ...(finalFailure ? ['', '## Final harness error (redacted)', asDiagnosticBlock(finalFailure)] : []),
    '',
    '## Output (last lines, secrets redacted)',
    asDiagnosticBlock(tail),
    ...(input.outputTail
      ? [
          '',
          '## Last error lines (at most 5 lines, 500 characters, secrets redacted)',
          asDiagnosticBlock(lastErrorLines(redactSecrets(input.outputTail)) || 'none'),
        ]
      : []),
    ...(input.startupFailure && input.launchCommand?.length
      ? [
          '',
          '## Launch command (secrets redacted)',
          asDiagnosticBlock(formatLaunchCommand(input.launchCommand)),
        ]
      : []),
    ...(input.writtenReport?.trim()
      ? [
          '',
          "## Report the worker wrote (secrets redacted; the worker's own words, not verified)",
          redactSecrets(input.writtenReport.trim()).slice(
            0,
            WRITTEN_REPORT_CHARS
          ),
        ]
      : []),
    '',
    '## Checks',
    'No checks were observed by 876. Treat every test, build or lint result as unverified until you run it.',
    '',
    '## Next action',
    cleanExit && !changed.length
      ? 'Review the working tree and verify the work before accepting it.'
      : nextAction(input, changed.length > 0),
  ].join('\n')
  return {
    kind: 'recovery',
    ...(cleanExit
      ? { status: 'partial' as const, result: 'partial' as const }
      : changed.length > 0 || input.classification.endReason === 'usage-limit'
      ? { status: 'partial' as const }
      : { status: 'final' as const, result: 'failed' as const }),
    title: `Recovery report (synthetic): ${cause}`,
    summary: `${cleanExit ? CLEAN_EXIT_NOTICE : '876 wrote this report because the worker ended without one.'} ${input.changes ? `${changed.length} changed paths; ${flagged.size} outside scope` : 'Changes not observed'}; no checks observed.${input.exit.leftoverProcessesStopped?.length ? ` ${input.exit.leftoverProcessesStopped.length} leftover process(es) stopped.` : ''}`,
    bodyMarkdown: body,
    sourceRef: recoverySourceRef(input.executionId, input.quotaAttempt),
  }
}

export function recoverySourceRef(executionId: string, quotaAttempt?: number) {
  const base = `daemon:recovery:${executionId}`
  return quotaAttempt === undefined ? base : `${base}:quota:${quotaAttempt}`
}
