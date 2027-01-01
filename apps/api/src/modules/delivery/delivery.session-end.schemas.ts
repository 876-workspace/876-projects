import { AGENT_SESSION_OUTCOMES } from '@876/projects/contracts'
import { z } from 'zod'

/**
 * The outcome of a session as callers send it. Tools built before the next
 * release still send `cancelled`. This is the only place that reads it, and it
 * goes with that release.
 */
export const sessionOutcomeSchema = z.preprocess(
  (value) => {
    const outcome = typeof value === 'string' ? value.toLowerCase() : value
    return outcome === 'cancelled' ? 'canceled' : outcome
  },
  z.enum(AGENT_SESSION_OUTCOMES, {
    error: `outcome: accepted values: ${AGENT_SESSION_OUTCOMES.join(', ')}`,
  })
)

/** A detail is stored only behind its reason, so it is refused without one. */
export function endDetailNeedsReason(
  body: { endReason?: string | null; endDetail?: string | null },
  context: z.RefinementCtx
): void {
  if (body.endDetail && !body.endReason)
    context.addIssue({
      code: 'custom',
      path: ['endReason'],
      message: 'endReason: required with endDetail.',
    })
}
