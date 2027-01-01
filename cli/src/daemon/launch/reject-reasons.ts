import type { DelegationRejectReason } from '@876/projects'
import type { AgentEndReason } from '@876/projects/agent-end-reason'

import type { RexLaunchErrorKind } from '../../runtimes/rex-runner.js'
import type { PreflightCode } from '../preflight.js'

/**
 * Refusals on the launch path carry one of three reasons. Usage, quota,
 * memory and capacity readings are advice and never appear here (D17, D18).
 */
export function rejectReasonForStartCode(
  code: string | undefined
): DelegationRejectReason | undefined {
  switch (code) {
    case 'access-unverified':
    case 'access-unsupported':
    case 'policy-refused':
    case 'launch-rules-unavailable':
      return 'unauthorized'
    case 'auth-required':
    case 'auth-check-failed':
      return 'invalid-credentials'
    case 'invalid-model':
    case 'effort-unsupported':
    case 'harness-unavailable':
    case 'workspace-missing':
    case 'workspace-not-installed':
    case 'workspace-missing-mcp':
    case 'mcp-unavailable':
    case 'no-install':
      return 'invalid-config'
    default:
      return undefined
  }
}

/** A Rex launch failure is always about how this machine or request is configured. */
export function rejectReasonForRexError(
  kind: RexLaunchErrorKind
): DelegationRejectReason {
  switch (kind) {
    case 'rex-unavailable':
    case 'rex-incompatible':
    case 'environment-invalid':
    case 'dependency-failed':
    case 'rex-launch-rejected':
      return 'invalid-config'
  }
}

export const endReasonFor = (
  code: PreflightCode | undefined
): AgentEndReason =>
  code === 'auth-required'
    ? 'auth'
    : code === 'access-unsupported' || code === 'policy-refused'
      ? 'permission-denied'
      : 'crashed'
