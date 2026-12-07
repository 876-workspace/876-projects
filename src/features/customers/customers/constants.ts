export const CUSTOMER_LINK_ROLES = [
  'primary',
  'sponsor',
  'partner',
  'stakeholder',
] as const
export type CustomerLinkRole = (typeof CUSTOMER_LINK_ROLES)[number]

export const ENGAGEMENT_PROJECT_ROLES = ['primary', 'affected'] as const
export type EngagementProjectRole = (typeof ENGAGEMENT_PROJECT_ROLES)[number]

export const BILLING_BASES = [
  'non-billable',
  'fixed',
  'hourly',
  'daily',
] as const
export type BillingBasis = (typeof BILLING_BASES)[number]

export const ENGAGEMENT_TYPES = [
  'build',
  'enhancement',
  'maintenance',
  'consulting',
  'discovery',
  'support',
] as const
export type EngagementType = (typeof ENGAGEMENT_TYPES)[number]

export const ENGAGEMENT_LIFECYCLE_STAGES = [
  'inquiry',
  'discovery',
  'proposed',
  'agreed',
  'active',
  'delivered',
  'aftercare',
  'closed',
] as const

export const INITIAL_ENGAGEMENT_STATUSES = [
  'inquiry',
  'discovery',
  'proposed',
] as const

export const BILLABLE_ENGAGEMENT_STATUSES = [
  'proposed',
  'agreed',
  'active',
  'delivered',
  'aftercare',
] as const

export const ENGAGEMENT_STATUSES = [
  ...ENGAGEMENT_LIFECYCLE_STAGES,
  'on_hold',
  'cancelled',
] as const
export type EngagementStatus = (typeof ENGAGEMENT_STATUSES)[number]

export const ENGAGEMENT_TRANSITIONS: Record<
  EngagementStatus,
  readonly EngagementStatus[]
> = {
  inquiry: ['discovery', 'proposed', 'on_hold', 'cancelled'],
  discovery: ['proposed', 'on_hold', 'cancelled'],
  proposed: ['discovery', 'agreed', 'on_hold', 'cancelled'],
  agreed: ['proposed', 'active', 'on_hold', 'cancelled'],
  active: ['delivered', 'on_hold', 'cancelled'],
  delivered: ['aftercare', 'closed', 'active', 'on_hold'],
  aftercare: ['closed', 'active', 'on_hold'],
  on_hold: [
    'inquiry',
    'discovery',
    'proposed',
    'agreed',
    'active',
    'delivered',
    'aftercare',
    'cancelled',
  ],
  closed: [],
  cancelled: [],
}

export function getAllowedTransitions(
  status: string
): readonly EngagementStatus[] {
  return ENGAGEMENT_TRANSITIONS[status as EngagementStatus] ?? []
}

export function isBillableEngagementStatus(status: string): boolean {
  return (BILLABLE_ENGAGEMENT_STATUSES as readonly string[]).includes(status)
}

const STATUS_LABELS: Record<EngagementStatus, string> = {
  inquiry: 'Inquiry',
  discovery: 'Discovery',
  proposed: 'Proposed',
  agreed: 'Agreed',
  active: 'Active',
  delivered: 'Delivered',
  aftercare: 'Aftercare',
  closed: 'Closed',
  on_hold: 'On hold',
  cancelled: 'Cancelled',
}

const TYPE_LABELS: Record<EngagementType, string> = {
  build: 'Build',
  enhancement: 'Enhancement',
  maintenance: 'Maintenance',
  consulting: 'Consulting',
  discovery: 'Discovery',
  support: 'Support',
}

const ROLE_LABELS: Record<CustomerLinkRole, string> = {
  primary: 'Primary',
  sponsor: 'Sponsor',
  partner: 'Partner',
  stakeholder: 'Stakeholder',
}

const ENGAGEMENT_PROJECT_ROLE_LABELS: Record<EngagementProjectRole, string> = {
  primary: 'Primary',
  affected: 'Affected',
}

const BILLING_BASIS_LABELS: Record<BillingBasis, string> = {
  'non-billable': 'Non-billable',
  fixed: 'Fixed',
  hourly: 'Hourly',
  daily: 'Daily',
}

export function formatEngagementStatus(status: string): string {
  return STATUS_LABELS[status as EngagementStatus] ?? status
}

export const CUSTOMER_STATUS_VIEWS = [
  { value: 'active', label: 'Active customers' },
  { value: 'archived', label: 'Archived customers' },
  { value: 'all', label: 'All customers' },
] as const

export const ENGAGEMENT_STATUS_VIEWS = [
  { value: 'active', label: 'Active engagements' },
  ...ENGAGEMENT_STATUSES.filter((status) => status !== 'active').map(
    (status) => ({
      value: status,
      label: STATUS_LABELS[status],
    })
  ),
  { value: 'all', label: 'All engagements' },
] as const

export function formatEngagementType(type: string): string {
  return TYPE_LABELS[type as EngagementType] ?? type
}

export function formatCustomerRole(role: string): string {
  return ROLE_LABELS[role as CustomerLinkRole] ?? role
}

export function formatEngagementProjectRole(role: string): string {
  return ENGAGEMENT_PROJECT_ROLE_LABELS[role as EngagementProjectRole] ?? role
}

export function formatBillingBasis(basis: string): string {
  return BILLING_BASIS_LABELS[basis as BillingBasis] ?? basis
}

export function formatEngagementNumber(number: number): string {
  return `ENG-${number}`
}

export function formatContactName(
  contact:
    | {
        salutation?: string | null
        firstName?: string | null
        lastName?: string | null
        email?: string | null
      }
    | null
    | undefined
): string {
  if (!contact) return '—'
  const parts = [contact.salutation, contact.firstName, contact.lastName]
    .map((p) => (typeof p === 'string' ? p.trim() : ''))
    .filter(Boolean)
  if (parts.length > 0) return parts.join(' ')
  return contact.email?.trim() || '—'
}

export function engagementStatusBadgeClass(status: string): string {
  switch (status) {
    case 'active':
      return 'bg-good-soft text-good-fg '
    case 'proposed':
    case 'agreed':
    case 'delivered':
    case 'aftercare':
      return 'bg-data-soft text-data-fg '
    case 'on_hold':
      return 'bg-warn-soft text-warn-fg '
    case 'cancelled':
      return 'bg-destructive/15 text-destructive'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export function formatUnixDay(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—'
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

export function formatInputDate(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return ''
  return new Date(seconds * 1000).toISOString().slice(0, 10)
}

export const CLIENT_REQUEST_CLASSIFICATIONS = [
  'defect',
  'feature',
  'change',
  'content',
  'support',
  'inquiry',
  'clarification',
] as const
export type ClientRequestClassification =
  (typeof CLIENT_REQUEST_CLASSIFICATIONS)[number]

export const CLIENT_REQUEST_DISPOSITIONS = [
  'pending',
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const
export type ClientRequestDisposition =
  (typeof CLIENT_REQUEST_DISPOSITIONS)[number]

export const DECIDED_CLIENT_REQUEST_DISPOSITIONS = [
  'in_scope',
  'warranty',
  'covered_by_agreement',
  'change_order',
  'new_engagement',
  'duplicate',
  'rejected',
  'deferred',
] as const
export type DecidedClientRequestDisposition =
  (typeof DECIDED_CLIENT_REQUEST_DISPOSITIONS)[number]

export const AI_TRIAGE_CONFIDENCES = ['low', 'medium', 'high'] as const
export type AiTriageConfidence = (typeof AI_TRIAGE_CONFIDENCES)[number]

export const CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
  'approved',
  'declined',
  'withdrawn',
  'expired',
  'scheduled',
  'implemented',
  'closed',
] as const
export type ChangeOrderStatus = (typeof CHANGE_ORDER_STATUSES)[number]

export const EDITABLE_CHANGE_ORDER_STATUSES = [
  'draft',
  'assessed',
  'internal_review',
  'sent',
] as const
export const APPROVED_CHANGE_ORDER_STATUSES = [
  'approved',
  'scheduled',
  'implemented',
  'closed',
] as const
export const ESTIMATABLE_CHANGE_ORDER_STATUSES = ['draft', 'assessed'] as const

export const CHANGE_ORDER_TRANSITIONS: Record<
  ChangeOrderStatus,
  readonly ChangeOrderStatus[]
> = {
  draft: ['assessed', 'internal_review', 'sent', 'withdrawn'],
  assessed: ['draft', 'internal_review', 'sent', 'withdrawn'],
  internal_review: ['draft', 'assessed', 'sent', 'declined', 'withdrawn'],
  sent: ['internal_review', 'approved', 'declined', 'withdrawn', 'expired'],
  approved: ['scheduled', 'implemented', 'closed'],
  scheduled: ['implemented', 'closed'],
  implemented: ['closed'],
  declined: [],
  withdrawn: [],
  expired: [],
  closed: [],
}

export function getAllowedChangeOrderTransitions(
  status: string
): readonly ChangeOrderStatus[] {
  return CHANGE_ORDER_TRANSITIONS[status as ChangeOrderStatus] ?? []
}

export function isEditableChangeOrderStatus(status: string): boolean {
  return (EDITABLE_CHANGE_ORDER_STATUSES as readonly string[]).includes(status)
}

export function isApprovedChangeOrderStatus(status: string): boolean {
  return (APPROVED_CHANGE_ORDER_STATUSES as readonly string[]).includes(status)
}

export function isEstimatableChangeOrderStatus(status: string): boolean {
  return (ESTIMATABLE_CHANGE_ORDER_STATUSES as readonly string[]).includes(
    status
  )
}

export const SCOPE_CHANGE_KINDS = ['added', 'modified', 'removed'] as const
export type ScopeChangeKind = (typeof SCOPE_CHANGE_KINDS)[number]

export const APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
  'deliverable',
  'handover',
  'agreement',
] as const
export type ApprovalSubjectType = (typeof APPROVAL_SUBJECT_TYPES)[number]

export const PHASE03_APPROVAL_SUBJECT_TYPES = [
  'scope_baseline',
  'change_order',
] as const
export type Phase03ApprovalSubjectType =
  (typeof PHASE03_APPROVAL_SUBJECT_TYPES)[number]

export const APPROVAL_KINDS = ['internal', 'client'] as const
export type ApprovalKind = (typeof APPROVAL_KINDS)[number]

export const APPROVAL_DECISIONS = [
  'pending',
  'approved',
  'rejected',
  'conditional',
] as const
export type ApprovalDecision = (typeof APPROVAL_DECISIONS)[number]

export const APPROVAL_TERMINAL_DECISIONS = [
  'approved',
  'rejected',
  'conditional',
] as const
export type ApprovalTerminalDecision =
  (typeof APPROVAL_TERMINAL_DECISIONS)[number]

export const APPROVAL_METHODS = [
  'portal',
  'email',
  'upload',
  'in_person',
] as const
export type ApprovalMethod = (typeof APPROVAL_METHODS)[number]

/**
 * Pre-Phase 05 ContactAccess approval methods: portal self-approval is excluded.
 */
export const INTERNAL_APPROVAL_METHODS = [
  'upload',
  'email',
  'in_person',
] as const
export type InternalApprovalMethod = (typeof INTERNAL_APPROVAL_METHODS)[number]

const REQUEST_CLASSIFICATION_LABELS: Record<
  ClientRequestClassification,
  string
> = {
  defect: 'Defect',
  feature: 'Feature',
  change: 'Change',
  content: 'Content',
  support: 'Support',
  inquiry: 'Inquiry',
  clarification: 'Clarification',
}

const REQUEST_DISPOSITION_LABELS: Record<ClientRequestDisposition, string> = {
  pending: 'Pending triage',
  in_scope: 'In scope',
  warranty: 'Warranty',
  covered_by_agreement: 'Covered by agreement',
  change_order: 'Change order',
  new_engagement: 'New engagement',
  duplicate: 'Duplicate',
  rejected: 'Rejected',
  deferred: 'Deferred',
}

const CHANGE_ORDER_STATUS_LABELS: Record<ChangeOrderStatus, string> = {
  draft: 'Draft',
  assessed: 'Assessed',
  internal_review: 'Internal review',
  sent: 'Sent',
  approved: 'Approved',
  declined: 'Declined',
  withdrawn: 'Withdrawn',
  expired: 'Expired',
  scheduled: 'Scheduled',
  implemented: 'Implemented',
  closed: 'Closed',
}

const SCOPE_CHANGE_KIND_LABELS: Record<ScopeChangeKind, string> = {
  added: 'Added',
  modified: 'Modified',
  removed: 'Removed',
}

const APPROVAL_SUBJECT_TYPE_LABELS: Record<ApprovalSubjectType, string> = {
  scope_baseline: 'Scope baseline',
  change_order: 'Change order',
  deliverable: 'Deliverable',
  handover: 'Handover',
  agreement: 'Agreement',
}

const APPROVAL_KIND_LABELS: Record<ApprovalKind, string> = {
  internal: 'Internal',
  client: 'Client',
}

const APPROVAL_DECISION_LABELS: Record<ApprovalDecision, string> = {
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  conditional: 'Conditional',
}

const APPROVAL_METHOD_LABELS: Record<ApprovalMethod, string> = {
  upload: 'Upload',
  email: 'Email',
  in_person: 'In person',
  portal: 'Portal',
}

export function formatClientRequestClassification(value: string): string {
  return (
    REQUEST_CLASSIFICATION_LABELS[value as ClientRequestClassification] ?? value
  )
}

export function formatClientRequestDisposition(value: string): string {
  return REQUEST_DISPOSITION_LABELS[value as ClientRequestDisposition] ?? value
}

export function formatClientRequestNumber(number: number): string {
  return `CRQ-${number}`
}

export function formatChangeOrderStatus(status: string): string {
  return CHANGE_ORDER_STATUS_LABELS[status as ChangeOrderStatus] ?? status
}

export function formatScopeChangeKind(kind: string): string {
  return SCOPE_CHANGE_KIND_LABELS[kind as ScopeChangeKind] ?? kind
}

export function formatApprovalSubjectType(subjectType: string): string {
  return (
    APPROVAL_SUBJECT_TYPE_LABELS[subjectType as ApprovalSubjectType] ??
    subjectType
  )
}

export function formatApprovalKind(kind: string): string {
  return APPROVAL_KIND_LABELS[kind as ApprovalKind] ?? kind
}

export function formatApprovalDecision(decision: string): string {
  return APPROVAL_DECISION_LABELS[decision as ApprovalDecision] ?? decision
}

export function formatApprovalMethod(method: string): string {
  return APPROVAL_METHOD_LABELS[method as ApprovalMethod] ?? method
}

export function requestDispositionBadgeClass(disposition: string): string {
  switch (disposition) {
    case 'pending':
      return 'bg-warn-soft text-warn-fg '
    case 'in_scope':
    case 'warranty':
    case 'covered_by_agreement':
      return 'bg-good-soft text-good-fg '
    case 'change_order':
    case 'new_engagement':
      return 'bg-data-soft text-data-fg '
    case 'rejected':
      return 'bg-destructive/15 text-destructive'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export function changeOrderStatusBadgeClass(status: string): string {
  switch (status) {
    case 'approved':
    case 'scheduled':
    case 'implemented':
      return 'bg-good-soft text-good-fg '
    case 'assessed':
    case 'internal_review':
    case 'sent':
      return 'bg-data-soft text-data-fg '
    case 'declined':
    case 'expired':
      return 'bg-destructive/15 text-destructive'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export function approvalDecisionBadgeClass(decision: string): string {
  switch (decision) {
    case 'approved':
      return 'bg-good-soft text-good-fg '
    case 'conditional':
      return 'bg-warn-soft text-warn-fg '
    case 'rejected':
      return 'bg-destructive/15 text-destructive'
    case 'pending':
      return 'bg-data-soft text-data-fg '
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export type ParsedAiTriageAssessment = {
  classification: ClientRequestClassification
  recommendedDisposition: ClientRequestDisposition
  reasoning: string
  matchedRequirementIds: string[]
  openQuestions: string[]
  confidence: AiTriageConfidence
}

export function parseAiTriageAssessment(
  raw: unknown
): ParsedAiTriageAssessment | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const record = raw as Record<string, unknown>
  if (
    typeof record.classification !== 'string' ||
    !(CLIENT_REQUEST_CLASSIFICATIONS as readonly string[]).includes(
      record.classification
    ) ||
    typeof record.recommendedDisposition !== 'string' ||
    !(CLIENT_REQUEST_DISPOSITIONS as readonly string[]).includes(
      record.recommendedDisposition
    ) ||
    typeof record.reasoning !== 'string' ||
    !record.reasoning.trim() ||
    typeof record.confidence !== 'string' ||
    !(AI_TRIAGE_CONFIDENCES as readonly string[]).includes(record.confidence)
  ) {
    return null
  }
  const matchedRequirementIds = Array.isArray(record.matchedRequirementIds)
    ? record.matchedRequirementIds.filter(
        (item): item is string => typeof item === 'string' && item.trim() !== ''
      )
    : []
  const openQuestions = Array.isArray(record.openQuestions)
    ? record.openQuestions.filter(
        (item): item is string => typeof item === 'string' && item.trim() !== ''
      )
    : []
  return {
    classification: record.classification as ClientRequestClassification,
    recommendedDisposition:
      record.recommendedDisposition as ClientRequestDisposition,
    reasoning: record.reasoning,
    matchedRequirementIds,
    openQuestions,
    confidence: record.confidence as AiTriageConfidence,
  }
}

export const HANDOVER_CATEGORIES = [
  'repo_transfer',
  'domain',
  'dns',
  'hosting',
  'analytics',
  'backups',
  'credentials',
  'documentation',
] as const
export type HandoverCategory = (typeof HANDOVER_CATEGORIES)[number]

export const HANDOVER_ITEM_STATUSES = [
  'pending',
  'completed',
  'not_applicable',
] as const
export type HandoverItemStatus = (typeof HANDOVER_ITEM_STATUSES)[number]

export const VAULT_POINTER_REGEX =
  /^vault:\/\/[a-z0-9][a-z0-9-]*\/[A-Za-z0-9._/-]{1,200}$/

const SECRET_ASSIGNMENT_OR_KEY_REGEX =
  /-----BEGIN (?:[A-Z ]* )?PRIVATE KEY-----|\b(?:password|token)\s*=/i

export function containsSecretShape(value: string): boolean {
  return SECRET_ASSIGNMENT_OR_KEY_REGEX.test(value) || /\S{121}/.test(value)
}

export function isValidVaultPointer(value: string): boolean {
  return VAULT_POINTER_REGEX.test(value)
}

export const CLOSE_READINESS_BLOCKING_CODES = [
  'pending_requests',
  'unaccepted_deliverables',
  'incomplete_handover',
  'invalid_status',
] as const
export type CloseReadinessBlockingCode =
  (typeof CLOSE_READINESS_BLOCKING_CODES)[number]

const CLOSE_READINESS_CODE_LABELS: Record<CloseReadinessBlockingCode, string> =
  {
    pending_requests: 'Pending client requests',
    unaccepted_deliverables: 'Unaccepted deliverables',
    incomplete_handover: 'Incomplete required handover items',
    invalid_status: 'Invalid engagement status',
  }

export function formatCloseReadinessBlockingCode(code: string): string {
  return CLOSE_READINESS_CODE_LABELS[code as CloseReadinessBlockingCode] ?? code
}

const HANDOVER_CATEGORY_LABELS: Record<HandoverCategory, string> = {
  repo_transfer: 'Repo transfer',
  domain: 'Domain',
  dns: 'DNS',
  hosting: 'Hosting',
  analytics: 'Analytics',
  backups: 'Backups',
  credentials: 'Credentials (vault pointer only)',
  documentation: 'Documentation',
}

const HANDOVER_ITEM_STATUS_LABELS: Record<HandoverItemStatus, string> = {
  pending: 'Pending',
  completed: 'Completed',
  not_applicable: 'Not applicable',
}

export function formatHandoverCategory(category: string): string {
  return HANDOVER_CATEGORY_LABELS[category as HandoverCategory] ?? category
}

export function formatHandoverItemStatus(status: string): string {
  return HANDOVER_ITEM_STATUS_LABELS[status as HandoverItemStatus] ?? status
}

export function handoverItemStatusBadgeClass(status: string): string {
  switch (status) {
    case 'completed':
      return 'bg-good-soft text-good-fg '
    case 'pending':
      return 'bg-warn-soft text-warn-fg '
    case 'not_applicable':
      return 'bg-muted text-muted-foreground'
    default:
      return 'bg-muted text-muted-foreground'
  }
}

export const RENEWAL_KINDS = ['agreement_expiry', 'warranty_expiry'] as const
export type RenewalKind = (typeof RENEWAL_KINDS)[number]

const RENEWAL_KIND_LABELS: Record<RenewalKind, string> = {
  agreement_expiry: 'Agreement expiry',
  warranty_expiry: 'Warranty expiry',
}

export function formatRenewalKind(kind: string): string {
  return RENEWAL_KIND_LABELS[kind as RenewalKind] ?? kind
}

export type WarrantyStatus = 'active' | 'expired' | 'not_set'

export function resolveWarrantyStatus(
  warrantyEndsAt: number | null | undefined,
  nowSeconds = Math.floor(Date.now() / 1000)
): WarrantyStatus {
  if (warrantyEndsAt === null || warrantyEndsAt === undefined) {
    return 'not_set'
  }
  return warrantyEndsAt >= nowSeconds ? 'active' : 'expired'
}

export function formatWarrantyStatus(status: WarrantyStatus): string {
  switch (status) {
    case 'active':
      return 'Active'
    case 'expired':
      return 'Expired'
    case 'not_set':
      return 'Not set'
  }
}

export function warrantyStatusBadgeClass(status: WarrantyStatus): string {
  switch (status) {
    case 'active':
      return 'bg-good-soft text-good-fg '
    case 'expired':
      return 'bg-destructive/15 text-destructive'
    case 'not_set':
      return 'bg-muted text-muted-foreground'
  }
}
