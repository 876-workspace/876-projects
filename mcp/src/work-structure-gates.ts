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
 * Production tools resolve the durable session event log before invoking
 * these gates. Unknown authorization fails closed.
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
