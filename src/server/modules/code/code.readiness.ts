/**
 * Merge readiness: a pure function over the stored pull request read model.
 * GitHub's `mergeableState` is authoritative for branch protection (R3), so
 * required reviewers and checks are never inferred from counts. `unknown` is
 * never ready (R2). The 876 verification gate is separate from GitHub evidence
 * and is satisfied only by 876 verification (R1, R6).
 */

export type VerificationState = 'pending' | 'passed' | 'failed' | 'not_required'

export type ReadinessItem = { code: string; message: string }

export type MergeReadiness = {
  state: 'ready' | 'blocked' | 'merged'
  blockers: ReadinessItem[]
  warnings: ReadinessItem[]
}

export type ReadinessInput = {
  state: string
  draft: boolean
  headSha: string | null
  mergeableState: string | null
  reviewState: string
  reviewers: {
    login: string
    kind: string
    bot: boolean
    state: string
  }[]
  checksState: string
  checks: {
    total: number
    pending: number
    failed: number
    headSha: string | null
    unresolved: unknown
  }
  verification: { state: VerificationState }
}

type NamedCheck = { name: string; state?: string }

function namedChecks(unresolved: unknown, state: 'PENDING' | 'FAILING') {
  if (!Array.isArray(unresolved)) return []
  return (unresolved as NamedCheck[])
    .filter(
      (check) =>
        typeof check?.name === 'string' &&
        (check.state === undefined ||
          check.state === state ||
          (state === 'FAILING' && check.state === 'CANCELLED'))
    )
    .map((check) => check.name)
}

const list = (names: string[], max = 3) =>
  names.length <= max
    ? names.join(', ')
    : `${names.slice(0, max).join(', ')} and ${names.length - max} more`

const mentions = (logins: string[]) => list(logins.map((l) => `@${l}`))

export function computeMergeReadiness(input: ReadinessInput): MergeReadiness {
  if (input.state === 'merged')
    return { state: 'merged', blockers: [], warnings: [] }
  const blockers: ReadinessItem[] = []
  const warnings: ReadinessItem[] = []
  const block = (code: string, message: string) =>
    blockers.push({ code, message })

  if (input.state === 'closed') {
    block('closed', 'This pull request was closed without merging.')
    return { state: 'blocked', blockers, warnings }
  }

  const mergeable = input.mergeableState
  if (input.draft || mergeable === 'draft')
    block('draft', 'This pull request is a draft. Mark it ready for review.')

  if (mergeable === 'dirty')
    block(
      'conflicts',
      'The branch has merge conflicts with its base branch. Resolve them on GitHub.'
    )
  if (mergeable === 'behind')
    block(
      'behind',
      'The branch is behind its base branch. Update it before merging.'
    )

  // Checks. A rollup for an older commit says nothing about the current head.
  if (
    input.checks.headSha &&
    input.headSha &&
    input.checks.headSha !== input.headSha
  )
    block(
      'checks-stale',
      'Check results belong to an earlier commit. Wait for checks on the latest commit.'
    )
  else if (input.checksState === 'PENDING' || input.checks.pending > 0) {
    const names = namedChecks(input.checks.unresolved, 'PENDING')
    block(
      'checks-pending',
      names.length
        ? `Checks are still running: ${list(names)}.`
        : `${input.checks.pending || 'Some'} check${input.checks.pending === 1 ? ' is' : 's are'} still running.`
    )
  } else if (input.checksState === 'FAILING' || input.checks.failed > 0) {
    const names = namedChecks(input.checks.unresolved, 'FAILING')
    const message = names.length
      ? `${names.length === 1 ? 'Check' : 'Checks'} failing: ${list(names)}.`
      : `${input.checks.failed || 'Some'} check${input.checks.failed === 1 ? ' is' : 's are'} failing.`
    // A non-required failing check leaves GitHub reporting clean or unstable.
    if (mergeable === 'unstable' || mergeable === 'clean')
      warnings.push({ code: 'checks-failing', message })
    else block('checks-failing', message)
  }

  const humans = input.reviewers.filter((r) => !r.bot && r.kind === 'user')
  const changes = humans
    .filter((r) => r.state === 'CHANGES_REQUESTED')
    .map((r) => r.login)
  if (changes.length)
    block(
      'changes-requested',
      `Changes requested by ${mentions(changes)}. They need to approve or the review must be dismissed.`
    )
  const hasApproval = humans.some((r) => r.state === 'APPROVED')
  if (mergeable === 'blocked') {
    if (!changes.length && !hasApproval) {
      const requested = input.reviewers
        .filter((r) => r.state === 'PENDING')
        .map((r) => r.login)
      block(
        'review-required',
        requested.length
          ? `A review is required. Review requested from ${mentions(requested)}.`
          : 'A review is required by the repository rules.'
      )
    } else if (
      !blockers.some((b) =>
        ['changes-requested', 'checks-pending', 'checks-failing'].includes(
          b.code
        )
      )
    )
      block(
        'branch-protection',
        'A branch protection rule is not satisfied. Open the pull request on GitHub for details.'
      )
  }

  if (mergeable === 'unstable' && !warnings.length)
    warnings.push({
      code: 'unstable',
      message:
        'A check that is not required is not passing. The pull request can still merge.',
    })

  if (mergeable === null || mergeable === 'unknown' || mergeable === undefined)
    block(
      'mergeability-unknown',
      'GitHub is still computing whether this pull request can merge. Check again shortly.'
    )

  if (input.verification.state === 'pending')
    block(
      'verification-pending',
      'Verification in 876 is required before merging and is not complete.'
    )
  else if (input.verification.state === 'failed')
    block(
      'verification-failed',
      'Verification in 876 failed. Fix the issue and verify it again.'
    )

  return {
    state: blockers.length ? 'blocked' : 'ready',
    blockers,
    warnings,
  }
}
