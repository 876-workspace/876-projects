import {
  describeFailureCause,
  formatDuration,
  lastErrorLines,
  type FailureCause,
} from '@876/projects/agent-daemon'
import type { CreateExecutionReportInput } from '@876/projects'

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

const COMMAND_ARG_CHARS = 160

/** The launch command on one line, long arguments (the prompt) shortened and secrets redacted. */
export function formatLaunchCommand(command: readonly string[]): string {
  return redactSecrets(
    command
      .map((arg) =>
        arg.length > COMMAND_ARG_CHARS
          ? `${arg.slice(0, COMMAND_ARG_CHARS)}... (${arg.length} chars)`
          : arg
      )
      .map((arg) => (/\s/.test(arg) ? JSON.stringify(arg) : arg))
      .join(' ')
  )
}

const refusedAsRoot = (input: RecoveryInput) =>
  Boolean(input.outputTail && ROOT_REFUSAL_PATTERN.test(input.outputTail))

/** The most of a worker's written report a recovery report carries. */
export const WRITTEN_REPORT_CHARS = 12_000

/** The cause named by the harness's last error lines, secrets redacted. */
export function outputCause(input: RecoveryInput): FailureCause {
  return describeFailureCause(
    input.outputTail ? redactSecrets(input.outputTail) : null
  )
}

const withLastError = (base: string, cause: FailureCause) =>
  cause.kind === 'unknown' && cause.text === 'unknown'
    ? base
    : `${base}: ${cause.text}`

/** The `{causeText}` of the guidance, from the classified end reason. */
export function causeText(input: RecoveryInput): string {
  const { endReason, modelError, endDetail } = input.classification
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

function nextAction(input: RecoveryInput, hasChanges: boolean): string {
  const { classification } = input
  const fromOutput = outputCause(input)
  if (fromOutput.kind === 'billing')
    return `${fromOutput.text}. Fix the ${input.harness} account (settle billing or change plan); do not re-delegate this Brief to it until then, because it will fail the same way.`
  if (refusedAsRoot(input))
    return `Claude Code refuses --dangerously-skip-permissions as root. Set "rootSandbox": true on the ${input.harness} install in ~/.876/accounts.json (IS_SANDBOX=1 reaches the worker), then re-delegate the same Brief.`
  if (classification.modelError)
    return `Choose a model ${input.harness} supports (${classification.endDetail ?? 'model rejected by harness'}) and re-delegate the same Brief.`
  if (classification.endReason === 'usage-limit')
    return 'Wait until the quota resets for this route, or delegate the same Brief without a target to use the next healthy route.'
  if (classification.endReason === 'auth')
    return `Fix the ${input.harness} account: sign it in again for this route, and do not re-delegate until it is signed in. Then re-delegate the same Brief.`
  if (classification.endReason === 'no-work')
    return `The worker exited without reaching 876, changing files or filing a report. Read the output above to see why ${input.harness} did nothing, then re-delegate the same Brief.`
  if (classification.runtimeStatus === 'startup_failed')
    return `Fix the environment (${classification.endDetail ?? causeText(input)}) and re-delegate the same Brief.`
  if (classification.endReason === 'max-runtime')
    return 'Re-delegate the same Brief with a continuationNote naming what is left; raise maxRuntimeMs if the work needs longer.'
  if (classification.endReason === 'canceled')
    return 'The worker was cancelled. Re-delegate the same Brief if the work is still wanted.'
  if (classification.endReason === 'crashed')
    return `The worker crashed (${input.exit.signal ?? `exit code ${input.exit.code}`}). Review the partial changes, then re-delegate the same Brief with a continuationNote.`
  if (classification.endReason === 'lost')
    return '876 could not observe the end of this worker. Inspect the working tree, then re-delegate the same Brief with a continuationNote.'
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
    `- Last activity: ${input.lastActivity ? `${input.lastActivity.text} (${input.lastActivity.time})` : 'none recorded'}`,
    ...(input.exit.leftoverProcessesStopped?.length
      ? [
          `- Leftover processes stopped: ${formatLeftoverProcessesNote(input.exit.leftoverProcessesStopped)}`,
        ]
      : []),
    '',
    '## Changes',
    changed.length
      ? input.changes?.diffStat || changed.join('\n')
      : 'No changes in the working tree since the worker started.',
    'Changes that existed before the worker started are excluded.',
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
    '## Output (last lines, secrets redacted)',
    tail,
    ...(input.outputTail
      ? [
          '',
          '## Last error lines (at most 5 lines, 500 characters, secrets redacted)',
          lastErrorLines(redactSecrets(input.outputTail)) || 'none',
        ]
      : []),
    ...(input.startupFailure && input.launchCommand?.length
      ? [
          '',
          '## Launch command (secrets redacted)',
          formatLaunchCommand(input.launchCommand),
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
    nextAction(input, changed.length > 0),
  ].join('\n')
  return {
    kind: 'recovery',
    ...(changed.length > 0 || input.classification.endReason === 'usage-limit'
      ? { status: 'partial' as const }
      : { status: 'final' as const, result: 'failed' as const }),
    title: `Recovery report (synthetic): ${cause}`,
    summary: `876 wrote this report because the worker ended without one. ${changed.length} changed paths; ${flagged.size} outside scope; no checks observed.${input.exit.leftoverProcessesStopped?.length ? ` ${input.exit.leftoverProcessesStopped.length} leftover process(es) stopped.` : ''}`,
    bodyMarkdown: body,
    sourceRef: recoverySourceRef(input.executionId, input.quotaAttempt),
  }
}

export function recoverySourceRef(executionId: string, quotaAttempt?: number) {
  const base = `daemon:recovery:${executionId}`
  return quotaAttempt === undefined ? base : `${base}:quota:${quotaAttempt}`
}
