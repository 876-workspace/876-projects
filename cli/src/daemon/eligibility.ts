import type { ExecutionPolicyEligibility } from '@876/projects/contracts'
import type { LaunchProfileEntry } from './profiles.js'

/** A launch profile with the Account it would run on, as the execution rules see it. */
export type EligibilityCandidate = {
  name: string
  profile: LaunchProfileEntry
  accountRef?: string
}

/** Asks the project's execution rules which routes may work on this Execution's Brief. */
export type EligibilityCheck = (
  candidates: EligibilityCandidate[]
) => Promise<ExecutionPolicyEligibility['results']>

export type EligibilityStepResult =
  | { ok: true; eligible: EligibilityCandidate[] }
  | { ok: false; message: string; details: Record<string, unknown> }

/**
 * Keeps the candidates the execution rules allow, in order. When none is
 * allowed the answer names the first refused route's rule and reason, never a
 * quota. A check that cannot be answered refuses: nothing launches unchecked.
 */
export async function runEligibilityStep(
  candidates: EligibilityCandidate[],
  check: EligibilityCheck
): Promise<EligibilityStepResult> {
  let results: ExecutionPolicyEligibility['results']
  try {
    results = await check(candidates)
  } catch (error) {
    return {
      ok: false,
      message: `The execution rules could not be checked (${error instanceof Error ? error.message : String(error)}), so no worker was launched.`,
      details: { reason: 'unavailable' },
    }
  }
  const verdicts = new Map(results.map((result) => [result.key, result]))
  const eligible = candidates.filter(
    (candidate) => verdicts.get(candidate.name)?.eligible === true
  )
  if (eligible.length > 0) return { ok: true, eligible }
  const refused = candidates.map((candidate) => ({
    profile: candidate.name,
    violations: verdicts.get(candidate.name)?.violations ?? [],
  }))
  const first = refused.find((entry) => entry.violations.length > 0)
  const violation = first?.violations[0]
  return {
    ok: false,
    message: violation
      ? `Profile ${first!.profile} may not work on this Brief. Execution rule ${violation.ruleIndex + 1}: ${violation.detail}. ${violation.reason}`
      : 'No profile may work on this Brief under the project execution rules.',
    details: { refused },
  }
}
