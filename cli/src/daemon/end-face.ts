import type { ExitClassification } from './classify.js'

/**
 * The fixed reasons the live view may show for a stopped worker (PROJ-214).
 * Raw harness or provider text never becomes one; it stays in the end detail,
 * which the live view only shows in Details.
 */
export const END_FACE_REASONS = [
  'out of quota',
  'crashed',
  'oom-killed',
  'cancelled',
  'lost',
  'never started',
  'taken over',
] as const
export type EndFaceReason = (typeof END_FACE_REASONS)[number]

/**
 * Why a worker never started, for the live view's launch failure row
 * ("4 launches failed: model not available"). A fixed word, never raw text.
 */
export const LAUNCH_CAUSES = [
  'model',
  'auth',
  'startup-timeout',
  'no-work',
  'startup-failed',
] as const
export type LaunchCause = (typeof LAUNCH_CAUSES)[number]

/** Stored in the final runtime update's metadata as `endFace`. */
export type EndFace = {
  reason: EndFaceReason
  /** Unix seconds when an out-of-quota limit resets, when known. */
  resetsAt: number | null
  /** Only on "never started": what kept the worker from starting. */
  cause?: LaunchCause
}

/**
 * Folds a classified exit into one face reason plus an optional reset time.
 * A clean or completed end has no reason. Sign-in refusals and startup
 * failures never started; a supervisor's cancel or runtime cap is cancelled;
 * an out-of-memory kill is oom-killed; any other failure crashed.
 */
export function classifyEndFace(
  classification: Pick<
    ExitClassification,
    'outcome' | 'runtimeStatus' | 'endReason' | 'modelError' | 'quota'
  >
): EndFace | null {
  const face = (
    reason: EndFaceReason,
    resetsAt: number | null = null
  ): EndFace => ({ reason, resetsAt })
  const neverStarted = (cause: LaunchCause): EndFace => ({
    ...face('never started'),
    cause,
  })
  const { endReason, outcome, runtimeStatus } = classification
  if (endReason === 'usage-limit')
    return face('out of quota', classification.quota?.resetAt ?? null)
  if (classification.modelError) return neverStarted('model')
  if (endReason === 'auth') return neverStarted('auth')
  if (endReason === 'startup-timeout') return neverStarted('startup-timeout')
  if (endReason === 'no-work') return neverStarted('no-work')
  if (runtimeStatus === 'startup_failed') return neverStarted('startup-failed')
  if (endReason === 'lost' || runtimeStatus === 'lost') return face('lost')
  if (
    endReason === 'canceled' ||
    endReason === 'max-runtime' ||
    endReason === 'timed-out' ||
    runtimeStatus === 'cancelled' ||
    outcome === 'cancelled'
  )
    return face('cancelled')
  if (outcome === 'handed_off') return face('taken over')
  if (outcome === 'completed' || endReason === 'completed') return null
  if (endReason === 'oom') return face('oom-killed')
  return face('crashed')
}

/** Short end-of-session summary for a refusal, so raw provider text is not the summary. */
export function endFaceSummary(face: EndFace): string {
  return `Stopped: ${face.reason}.`
}
