import type { ContactCapability } from '@876/projects/customers'

export type PortalSection =
  | 'overview'
  | 'scope'
  | 'deliverables'
  | 'changelog'
  | 'requests'
  | 'documents'
  | 'invoices'

/** The capability that opens each portal section; the API enforces the same rule. */
export const PORTAL_SECTIONS: readonly {
  key: PortalSection
  label: string
  segment: string
  requires: ContactCapability
}[] = [
  { key: 'overview', label: 'Overview', segment: '', requires: 'view' },
  {
    key: 'scope',
    label: 'Scope and changes',
    segment: 'scope',
    requires: 'view',
  },
  {
    key: 'deliverables',
    label: 'Deliverables',
    segment: 'deliverables',
    requires: 'view',
  },
  {
    key: 'changelog',
    label: 'Changelog',
    segment: 'changelog',
    requires: 'view',
  },
  {
    key: 'requests',
    label: 'Requests',
    segment: 'requests',
    requires: 'request',
  },
  {
    key: 'documents',
    label: 'Documents',
    segment: 'documents',
    requires: 'view',
  },
  {
    key: 'invoices',
    label: 'Invoices',
    segment: 'invoices',
    requires: 'view_invoices',
  },
]

export const DEFAULT_PORTAL_BASE = '/portal'

export function canAccess(
  capabilities: readonly string[],
  required: ContactCapability
): boolean {
  return capabilities.includes(required)
}

export function sectionFromSegment(
  segment: string | undefined
): PortalSection | null {
  if (segment === undefined || segment === '') return 'overview'
  return (
    PORTAL_SECTIONS.find((section) => section.segment === segment)?.key ?? null
  )
}

export function portalEngagementHref(
  baseHref: string,
  engagementId: string,
  segment = ''
): string {
  const root = `${baseHref}/engagements/${encodeURIComponent(engagementId)}`
  return segment ? `${root}/${segment}` : root
}

const STATUS_LABELS: Record<string, string> = {
  received: 'Received',
  in_scope: 'Accepted as in scope',
  warranty: 'Covered by warranty',
  covered_by_agreement: 'Covered by your agreement',
  change_order: 'Needs a change order',
  new_engagement: 'Handled as a new project',
  duplicate: 'Already raised',
  rejected: 'Not going ahead',
  deferred: 'Deferred',
  sent: 'Awaiting your decision',
  approved: 'Approved',
  conditional: 'Conditionally approved',
  declined: 'Declined',
  expired: 'Expired',
  scheduled: 'Scheduled',
  implemented: 'Implemented',
  closed: 'Closed',
  planned: 'Planned',
  in_progress: 'In progress',
  ready_for_review: 'Ready for your review',
  accepted: 'Accepted',
  final: 'Final',
  draft: 'Draft',
  requested: 'Requested',
  SENT: 'Sent',
  PENDING_APPROVAL: 'Pending approval',
  OPEN: 'Open',
  PARTIALLY_PAID: 'Partially paid',
  OVERDUE: 'Overdue',
  PAID: 'Paid',
  UNCOLLECTIBLE: 'Uncollectible',
}

export function formatPortalStatus(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll('_', ' ')
}

export function formatPortalDay(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—'
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

export const CLIENT_REQUEST_KINDS: readonly { value: string; label: string }[] =
  [
    { value: 'inquiry', label: 'Question' },
    { value: 'defect', label: 'Something is broken' },
    { value: 'feature', label: 'A new feature' },
    { value: 'change', label: 'A change to what was agreed' },
    { value: 'content', label: 'Content update' },
    { value: 'support', label: 'Support' },
    { value: 'clarification', label: 'Clarification' },
  ]
