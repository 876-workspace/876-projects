import type { DeliveryEventType } from '@876/projects/contracts'

// Reviewed sentence-style labels for durable delivery event identifiers.
// Storage and API contracts keep the machine-readable type; Live surfaces
// render these labels instead. Unknown values fall back to a generic
// humanizer so new event types stay readable pending review.
const DELIVERY_EVENT_LABELS: Record<DeliveryEventType, string> = {
  'run.created': 'Run created',
  'run.status-changed': 'Run status changed',
  'run.completed': 'Run completed',
  'delivery.finalized': 'Delivery finalized',
  'delivery.issue-lifecycle-retried': 'Issue completion retried',
  'delivery.resume-requested': 'Resume requested',
  'execution.interrupted': 'Execution interrupted',
  'run.failed': 'Run failed',
  'step.created': 'Step created',
  'step.status-changed': 'Step status changed',
  'brief.created': 'Brief created',
  'brief.dispatched': 'Brief dispatched',
  'execution.created': 'Execution created',
  'execution.continued': 'Execution continued',
  'execution.delegated': 'Worker delegated',
  'execution.runtime-attribution-changed': 'Runtime attribution changed',
  'execution.late-exit-recorded': 'Execution exit recorded late',
  'execution.corrected-by-late-exit-fact':
    'Execution corrected by late exit fact',
  'execution.started': 'Execution started',
  'execution.stage-changed': 'Execution stage changed',
  'execution.completed': 'Execution completed',
  'execution.failed': 'Execution failed',
  'execution.canceled': 'Execution canceled',
  'execution.quota-exhausted': 'Execution quota exhausted',
  'execution.killed': 'Execution killed',
  'execution.accepted': 'Execution accepted',
  'execution.changed-by-admin': 'Execution changed by an administrator',
  'report.submitted': 'Report submitted',
  'report.finalized': 'Report finalized',
  'report.superseded': 'Report superseded',
  'decision.created': 'Decision created',
  'decision.accepted': 'Decision accepted',
  'decision.rejected': 'Decision rejected',
  'decision.superseded': 'Decision superseded',
  'verification.created': 'Verification created',
  'verification.passed': 'Verification passed',
  'verification.failed': 'Verification failed',
  'verification.skipped': 'Verification skipped',
  'development-link.created': 'Development link added',
  'task.created': 'Task created',
  'task.status-changed': 'Task status changed',
  'tasks.synced': 'Tasks synced',
  'archive.accessed': 'Archive accessed',
  'delegation-token.issued': 'Delegation token issued',
  'delegation-token.rotated': 'Delegation token rotated',
  'delegation-token.revoked': 'Delegation token revoked',
  'work-handoff.created': 'Handed to a cloud agent',
  'execution.reconciliation-finding': 'Runtime reconciliation finding',
  'execution-policy.allowed': 'Execution policy allowed the worker',
  'execution-policy.refused': 'Execution policy refused the worker',
}

export function humanizeEventText(value: string): string {
  const words = value
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!words) return ''
  return `${words[0]?.toLocaleUpperCase()}${words.slice(1)}`
}

export function formatDeliveryEventLabel(eventType: string): string {
  return Object.hasOwn(DELIVERY_EVENT_LABELS, eventType)
    ? DELIVERY_EVENT_LABELS[eventType as DeliveryEventType]
    : humanizeEventText(eventType)
}
