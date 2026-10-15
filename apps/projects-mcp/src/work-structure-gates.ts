import {
  canMerge,
  canVerify,
  isActionAuthorized,
  type AuthorizedAction,
  type CurrentPermission,
  type WorkLint,
} from '@876/projects/contracts'

/**
 * 876 Projects Work Structure v3 — deterministic low-level gates.
 *
 * Guidance is advisory; these gates reject. Two enforcement sources:
 *
 * 1. Declared session permission (full v3 model). Callers that declare
 *    their authorized actions get deterministic allow/reject decisions
 *    from `checkAuthorizationGate`. The durable event log lives in the
 *    Projects API; until it lands, declaration is the platform's best
 *    available information.
 * 2. In-process implementNow registry (Phase-0 bridge). Selections from
 *    `development_work_prepare` in this server process are remembered so
 *    a record-only preparation immediately rejects a later
 *    implementation Run/Execution/Step in the same session. Issues never
 *    prepared in this process pass with no verdict — cross-process
 *    resumes must not break.
 */

// ---------------------------------------------------------------------------
// Declared-permission gates (v3 §6)
// ---------------------------------------------------------------------------

export type GateRequirement =
  | { anyOf: AuthorizedAction[] }
  | { action: AuthorizedAction }
  | { merge: true }
  | { verify: true }

export type GateVerdict =
  { allowed: true } | { allowed: false; code: string; message: string }

const REMEDY_SUFFIX =
  'Declare the user authorization that permits this action, or stop: record-only tracking creates no Run, implementation Execution, Live work session, Tasks, or verification claiming work started.'

function requirementLabel(requirement: GateRequirement): string {
  if ('merge' in requirement) return 'integrate without a merge prohibition'
  if ('verify' in requirement) return 'verify (implied by implement/fix)'
  if ('action' in requirement) return requirement.action
  return requirement.anyOf.join(' or ')
}

export function checkAuthorizationGate(
  permission: CurrentPermission | null,
  requirement: GateRequirement,
  tool: string
): GateVerdict {
  if (permission === null)
    return {
      allowed: false,
      code: 'projects/authorization-undeclared',
      message: `${tool} requires ${requirementLabel(requirement)}, but this session declared no authorization. ${REMEDY_SUFFIX}`,
    }

  const allowed =
    'merge' in requirement
      ? canMerge(permission)
      : 'verify' in requirement
        ? canVerify(permission)
        : 'action' in requirement
          ? isActionAuthorized(permission, requirement.action)
          : requirement.anyOf.some((action) =>
              isActionAuthorized(permission, action)
            )

  if (allowed) return { allowed: true }
  return {
    allowed: false,
    code: 'projects/authorization-denied',
    message: `${tool} requires ${requirementLabel(requirement)}; current permission is [${permission.authorizedActions.join(', ') || 'none'}] with prohibitions [${permission.prohibitions.join(', ') || 'none'}]. ${REMEDY_SUFFIX}`,
  }
}

// ---------------------------------------------------------------------------
// In-process implementNow registry (Phase-0 bridge)
// ---------------------------------------------------------------------------

const implementNowByIssueRef = new Map<string, boolean>()

function normalizeIssueRef(ref: string): string {
  return ref.trim().toLowerCase()
}

/** Remember a `development_work_prepare` implementNow selection. */
export function recordPrepareSelection(
  issueRef: string,
  implementNow: boolean
): void {
  implementNowByIssueRef.set(normalizeIssueRef(issueRef), implementNow)
}

/** Forget selections (tests and session teardown). */
export function clearPrepareSelections(): void {
  implementNowByIssueRef.clear()
}

/**
 * Returns a rejection when this server process prepared `issueRef`
 * record-only and `tool` now attempts implementation work.
 * Unknown refs pass: preparation may live in another process.
 */
export function checkImplementNow(issueRef: string, tool: string): GateVerdict {
  const selection = implementNowByIssueRef.get(normalizeIssueRef(issueRef))
  if (selection === undefined || selection === true) return { allowed: true }
  return {
    allowed: false,
    code: 'projects/record-only-session',
    message: `${tool} creates implementation state for ${issueRef}, but this session prepared it record-only (implementNow was false). Call development_work_prepare with implementNow for this Issue once the user authorizes implement or fix. ${REMEDY_SUFFIX}`,
  }
}

// ---------------------------------------------------------------------------
// Advisory lint attachment
// ---------------------------------------------------------------------------

export function formatLintWarnings(lints: WorkLint[]): string {
  return lints
    .map((lint) => `Warning [${lint.code}]: ${lint.message}`)
    .join('\n')
}

export function withLintWarnings(text: string, lints: WorkLint[]): string {
  if (lints.length === 0) return text
  return `${text}\n${formatLintWarnings(lints)}`
}
