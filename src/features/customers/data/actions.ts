import type {
  AgreementType,
  AgreementStatus,
  DeliverableStatus,
  CreateDocumentEntryInput,
  CreateHandoverItemInput,
  ApprovalKind,
  ApprovalSubjectType,
  ApprovalTerminalDecision,
  BillingBasis,
  BillingQuoteLineInput,
  ChangeOrderScopeChangeInputItem,
  ChangeOrderStatus,
  ClientRequestClassification,
  ContactCapability,
  CreateApprovalInput,
  CreateChangeOrderForEngagementInput,
  CreateChangeOrderQuoteInput,
  CreateClientRequestInput,
  CreateEngagementInput,
  CreateScopeBaselineInput,
  CustomerProjectRole,
  DecideApprovalInput,
  DecideClientRequestDispositionInput,
  DecidedClientRequestDisposition,
  EngagementProjectRole,
  EngagementStatus,
  EngagementType,
  HandoverChecklistCategory,
  HandoverChecklistStatus,
  IntakeCrmRequestInput,
  PromoteChangeOrderToBaselineInput,
  ScopeBaselineDeliverableSnapshot,
  ScopeChangeKind,
  TransitionEngagementInput,
  UpdateChangeOrderInput,
  UpdateClientRequestInput,
  UpdateEngagementInput,
  UpdateHandoverItemInput,
} from '@876/projects/customers'
import {
  HANDOVER_CHECKLIST_CATEGORIES,
  HANDOVER_CHECKLIST_STATUSES,
  createHandoverItemSchema,
  updateHandoverItemSchema,
  validateHandoverItemSecurity,
} from '@876/projects/customers'
import {
  APPROVAL_KINDS,
  APPROVAL_SUBJECT_TYPES,
  APPROVAL_TERMINAL_DECISIONS,
  BILLING_BASES,
  CHANGE_ORDER_STATUSES,
  CLIENT_REQUEST_CLASSIFICATIONS,
  CUSTOMER_LINK_ROLES,
  DECIDED_CLIENT_REQUEST_DISPOSITIONS,
  ENGAGEMENT_PROJECT_ROLES,
  ENGAGEMENT_STATUSES,
  ENGAGEMENT_TYPES,
  INTERNAL_APPROVAL_METHODS,
  SCOPE_CHANGE_KINDS,
  type InternalApprovalMethod,
} from '../customers/constants.js'
import type { HostedWebContext } from './context.js'
import { customerErrorMessage } from './loaders.js'
import { parseIsoDay } from './period.js'

/**
 * Mutations behind Customers server actions. They run against
 * the request's context and return a result instead of throwing; permission
 * and state rules are enforced by the Projects API, whose message is surfaced.
 */
export type ActionResult = { ok: true } | { ok: false; message: string }

const OK: ActionResult = { ok: true }
const failure = (message: string): ActionResult => ({ ok: false, message })

const CONTACT_CAPABILITY_KEYS = [
  'view',
  'request',
  'comment',
  'review',
  'approve_scope',
  'approve_spend',
  'sign',
  'view_invoices',
] as const satisfies readonly ContactCapability[]

/** Capabilities ticked in a form, in canonical order, ignoring anything unknown. */
export function pickContactCapabilities(
  selected: readonly string[]
): ContactCapability[] {
  return CONTACT_CAPABILITY_KEYS.filter((key) => selected.includes(key))
}

export function inviteContactAccess(
  ctx: HostedWebContext,
  values: {
    contactId?: string
    billingCustomerId?: string
    scopeType?: string
    scopeId?: string
    capabilities: readonly string[]
  }
): Promise<ActionResult> {
  const contactId = values.contactId?.trim()
  const billingCustomerId = values.billingCustomerId?.trim()
  const scopeId = values.scopeId?.trim()
  if (!contactId) return Promise.resolve(failure('Choose a contact.'))
  if (!billingCustomerId || !scopeId)
    return Promise.resolve(failure('Choose what the contact can access.'))
  if (values.scopeType !== 'engagement' && values.scopeType !== 'project')
    return Promise.resolve(failure('Choose an engagement or a project.'))
  const capabilities = pickContactCapabilities(values.capabilities)
  if (capabilities.length === 0)
    return Promise.resolve(
      failure('Choose at least one thing the contact may do.')
    )
  return (async (): Promise<ActionResult> => {
    try {
      const res = await ctx.client.contactAccess.invite(
        ctx.organizationId,
        {
          contactId,
          billingCustomerId,
          scopeType: values.scopeType as 'engagement' | 'project',
          scopeId,
          capabilities,
        },
        { actorUserId: ctx.userId }
      )
      if (res.error) return failure(customerErrorMessage(res.error))
      return res.data.linkSent
        ? OK
        : failure(
            'Access was saved, but the sign-in link could not be sent. Use Send link to try again.'
          )
    } catch (error) {
      return failure(customerErrorMessage(error))
    }
  })()
}

export function updateContactAccess(
  ctx: HostedWebContext,
  accessId: string,
  values: { capabilities: readonly string[] }
): Promise<ActionResult> {
  const capabilities = pickContactCapabilities(values.capabilities)
  if (capabilities.length === 0)
    return Promise.resolve(
      failure('Choose at least one thing the contact may do.')
    )
  return runCustomer(() =>
    ctx.client.contactAccess.update(
      ctx.organizationId,
      accessId,
      { capabilities },
      { actorUserId: ctx.userId }
    )
  )
}

export function revokeContactAccess(
  ctx: HostedWebContext,
  accessId: string
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.contactAccess.revoke(ctx.organizationId, accessId, {
      actorUserId: ctx.userId,
    })
  )
}

export function sendContactLink(
  ctx: HostedWebContext,
  accessId: string
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.contactAccess.sendLink(ctx.organizationId, accessId, {
      actorUserId: ctx.userId,
    })
  )
}

async function runCustomer(
  step: () => Promise<{ error: { message: string } | null }>
): Promise<ActionResult> {
  try {
    const res = await step()
    return res.error ? failure(customerErrorMessage(res.error)) : OK
  } catch (error) {
    return failure(customerErrorMessage(error))
  }
}

function asEnum<const T extends readonly string[]>(
  values: T,
  raw: string | undefined
): T[number] | undefined {
  if (!raw) return undefined
  return (values as readonly string[]).includes(raw)
    ? (raw as T[number])
    : undefined
}

function parseUnixDay(
  raw: string | undefined,
  label: string
): { ok: true; value: number | undefined } | { ok: false; message: string } {
  const trimmed = raw?.trim()
  if (!trimmed) return { ok: true, value: undefined }
  const seconds = parseIsoDay(trimmed)
  if (seconds === null) {
    return { ok: false, message: `Invalid ${label} date.` }
  }
  return { ok: true, value: seconds }
}

function normalizeCurrency(
  raw: string | undefined
): { ok: true; value: string | undefined } | { ok: false; message: string } {
  const trimmed = raw?.trim()
  if (!trimmed) return { ok: true, value: undefined }
  if (!/^[A-Za-z]{3}$/.test(trimmed)) {
    return { ok: false, message: 'Currency must be a 3-letter ISO code.' }
  }
  return { ok: true, value: trimmed.toUpperCase() }
}

export async function linkProjectCustomer(
  ctx: HostedWebContext,
  input: {
    projectId: string
    billingCustomerId: string
    role?: string
    isPrimary?: boolean
  }
): Promise<ActionResult> {
  const projectId = input.projectId.trim()
  const billingCustomerId = input.billingCustomerId.trim()
  if (!projectId || !billingCustomerId) {
    return failure('Project and customer are required.')
  }
  const role = asEnum(CUSTOMER_LINK_ROLES, input.role?.trim()) as
    CustomerProjectRole | undefined
  if (input.role && !role) {
    return failure('Invalid customer link role.')
  }
  const isPrimary =
    role === 'primary' && input.isPrimary === false ? true : input.isPrimary
  return runCustomer(() =>
    ctx.client.customers.linkProject(ctx.organizationId, projectId, {
      billingCustomerId,
      ...(role ? { role } : {}),
      ...(isPrimary !== undefined ? { isPrimary } : {}),
    })
  )
}

export async function updateProjectCustomerLink(
  ctx: HostedWebContext,
  input: {
    projectId: string
    linkId: string
    role?: string
    isPrimary?: boolean
  }
): Promise<ActionResult> {
  const projectId = input.projectId.trim()
  const linkId = input.linkId.trim()
  if (!projectId || !linkId) {
    return failure('Project and link ID are required.')
  }
  const role = asEnum(CUSTOMER_LINK_ROLES, input.role?.trim()) as
    CustomerProjectRole | undefined
  if (input.role && !role) {
    return failure('Invalid customer link role.')
  }
  const isPrimary = role === 'primary' ? true : input.isPrimary
  if (role === undefined && isPrimary === undefined) {
    return failure('Provide at least one link field to update.')
  }
  return runCustomer(() =>
    ctx.client.customers.updateProjectLink(
      ctx.organizationId,
      projectId,
      linkId,
      {
        ...(role !== undefined ? { role } : {}),
        ...(isPrimary !== undefined ? { isPrimary } : {}),
      }
    )
  )
}

export async function unlinkProjectCustomer(
  ctx: HostedWebContext,
  input: { projectId: string; linkId: string }
): Promise<ActionResult> {
  const projectId = input.projectId.trim()
  const linkId = input.linkId.trim()
  if (!projectId || !linkId) {
    return failure('Project and link ID are required.')
  }
  return runCustomer(() =>
    ctx.client.customers.unlinkProject(ctx.organizationId, projectId, linkId)
  )
}

export async function createEngagement(
  ctx: HostedWebContext,
  input: {
    billingCustomerId: string
    billingProjectId?: string
    name: string
    type?: string
    status?: string
    ownerUserId?: string
    primaryContactId?: string
    startsAt?: string
    targetEndAt?: string
    warrantyEndsAt?: string
    coverageNotes?: string
    billingBasis?: string
    currency?: string
    projectId?: string
    projectRole?: string
  }
): Promise<ActionResult> {
  const billingCustomerId = input.billingCustomerId.trim()
  const name = input.name.trim()
  if (!billingCustomerId) return failure('Customer is required.')
  if (!name) return failure('Engagement name is required.')

  const type = asEnum(ENGAGEMENT_TYPES, input.type?.trim()) as
    EngagementType | undefined
  if (input.type?.trim() && !type) return failure('Invalid engagement type.')

  const status = asEnum(ENGAGEMENT_STATUSES, input.status?.trim()) as
    EngagementStatus | undefined
  if (input.status?.trim() && !status) {
    return failure('Invalid engagement status.')
  }

  const billingBasis = asEnum(BILLING_BASES, input.billingBasis?.trim()) as
    BillingBasis | undefined
  if (input.billingBasis?.trim() && !billingBasis) {
    return failure('Invalid billing basis.')
  }

  const starts = parseUnixDay(input.startsAt, 'start')
  if (!starts.ok) return failure(starts.message)
  const target = parseUnixDay(input.targetEndAt, 'target end')
  if (!target.ok) return failure(target.message)
  const warranty = parseUnixDay(input.warrantyEndsAt, 'warranty end')
  if (!warranty.ok) return failure(warranty.message)
  const currency = normalizeCurrency(input.currency)
  if (!currency.ok) return failure(currency.message)

  const projectId = input.projectId?.trim()
  const projectRole = asEnum(
    ENGAGEMENT_PROJECT_ROLES,
    input.projectRole?.trim()
  ) as EngagementProjectRole | undefined
  if (input.projectRole?.trim() && !projectRole) {
    return failure('Invalid engagement project role.')
  }

  const payload: CreateEngagementInput = {
    billingCustomerId,
    name,
    ownerUserId: input.ownerUserId?.trim() || ctx.userId,
    ...(type ? { type } : {}),
    ...(status ? { status } : {}),
    ...(input.billingProjectId?.trim()
      ? { billingProjectId: input.billingProjectId.trim() }
      : {}),
    ...(input.primaryContactId?.trim()
      ? { primaryContactId: input.primaryContactId.trim() }
      : {}),
    ...(starts.value !== undefined ? { startsAt: starts.value } : {}),
    ...(target.value !== undefined ? { targetEndAt: target.value } : {}),
    ...(warranty.value !== undefined ? { warrantyEndsAt: warranty.value } : {}),
    ...(input.coverageNotes?.trim()
      ? { coverageNotes: input.coverageNotes.trim() }
      : {}),
    ...(billingBasis ? { billingBasis } : {}),
    ...(currency.value ? { currency: currency.value } : {}),
    ...(projectId
      ? {
          projects: [
            { projectId, ...(projectRole ? { role: projectRole } : {}) },
          ],
        }
      : {}),
  }

  return runCustomer(() =>
    ctx.client.engagements.create(ctx.organizationId, payload)
  )
}

export async function updateEngagement(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    name?: string
    type?: string
    ownerUserId?: string
    billingProjectId?: string
    primaryContactId?: string
    startsAt?: string
    targetEndAt?: string
    completedAt?: string
    warrantyEndsAt?: string
    coverageNotes?: string
  }
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')

  const type = asEnum(ENGAGEMENT_TYPES, input.type?.trim()) as
    EngagementType | undefined
  if (input.type?.trim() && !type) return failure('Invalid engagement type.')

  const starts = parseUnixDay(input.startsAt, 'start')
  if (!starts.ok) return failure(starts.message)
  const target = parseUnixDay(input.targetEndAt, 'target end')
  if (!target.ok) return failure(target.message)
  const completed = parseUnixDay(input.completedAt, 'completed')
  if (!completed.ok) return failure(completed.message)
  const warranty = parseUnixDay(input.warrantyEndsAt, 'warranty end')
  if (!warranty.ok) return failure(warranty.message)

  const payload: UpdateEngagementInput = {}
  if (input.name?.trim()) payload.name = input.name.trim()
  if (type) payload.type = type
  if (input.ownerUserId?.trim()) payload.ownerUserId = input.ownerUserId.trim()
  if (input.billingProjectId !== undefined) {
    payload.billingProjectId = input.billingProjectId.trim() || null
  }
  if (input.primaryContactId !== undefined) {
    payload.primaryContactId = input.primaryContactId.trim() || null
  }
  if (input.startsAt !== undefined) {
    payload.startsAt = starts.value ?? null
  }
  if (input.targetEndAt !== undefined) {
    payload.targetEndAt = target.value ?? null
  }
  if (input.completedAt !== undefined) {
    payload.completedAt = completed.value ?? null
  }
  if (input.warrantyEndsAt !== undefined) {
    payload.warrantyEndsAt = warranty.value ?? null
  }
  if (input.coverageNotes !== undefined) {
    payload.coverageNotes = input.coverageNotes.trim() || null
  }

  if (Object.keys(payload).length === 0) {
    return failure('Provide at least one field to update.')
  }

  return runCustomer(() =>
    ctx.client.engagements.update(ctx.organizationId, id, payload)
  )
}

export async function transitionEngagement(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    status: string
    billingProjectId?: string
    billingBasis?: string
    currency?: string
  }
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')

  const status = asEnum(ENGAGEMENT_STATUSES, input.status.trim()) as
    EngagementStatus | undefined
  if (!status) return failure('Invalid target engagement status.')

  const billingBasis = asEnum(BILLING_BASES, input.billingBasis?.trim()) as
    BillingBasis | undefined
  if (input.billingBasis?.trim() && !billingBasis) {
    return failure('Invalid billing basis.')
  }

  const currency = normalizeCurrency(input.currency)
  if (!currency.ok) return failure(currency.message)

  const payload: TransitionEngagementInput = {
    status,
    ...(input.billingProjectId?.trim()
      ? { billingProjectId: input.billingProjectId.trim() }
      : {}),
    ...(billingBasis ? { billingBasis } : {}),
    ...(currency.value ? { currency: currency.value } : {}),
  }

  return runCustomer(() =>
    ctx.client.engagements.transition(ctx.organizationId, id, payload)
  )
}

export async function linkEngagementProject(
  ctx: HostedWebContext,
  engagementId: string,
  input: { projectId: string; role?: string }
): Promise<ActionResult> {
  const id = engagementId.trim()
  const projectId = input.projectId.trim()
  if (!id || !projectId) {
    return failure('Engagement and project are required.')
  }
  const role = asEnum(ENGAGEMENT_PROJECT_ROLES, input.role?.trim()) as
    EngagementProjectRole | undefined
  if (input.role?.trim() && !role) {
    return failure('Invalid engagement project role.')
  }
  return runCustomer(() =>
    ctx.client.engagements.linkProject(ctx.organizationId, id, {
      projectId,
      ...(role ? { role } : {}),
    })
  )
}

export async function unlinkEngagementProject(
  ctx: HostedWebContext,
  engagementId: string,
  projectId: string
): Promise<ActionResult> {
  const id = engagementId.trim()
  const targetProjectId = projectId.trim()
  if (!id || !targetProjectId) {
    return failure('Engagement and project are required.')
  }
  return runCustomer(() =>
    ctx.client.engagements.unlinkProject(
      ctx.organizationId,
      id,
      targetProjectId
    )
  )
}

function parseTokenList(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseLineList(raw: string | undefined): string[] {
  if (!raw) return []
  return raw
    .split(/\r?\n/)
    .map((item) => item.trim())
    .filter(Boolean)
}

function parseDeliverableLines(
  raw: string | undefined
): ScopeBaselineDeliverableSnapshot[] {
  return parseLineList(raw).map((name, index) => ({
    id: `del_${index + 1}`,
    name,
  }))
}

function parseScopeChangeLines(
  raw: string | undefined
):
  | { ok: true; value: ChangeOrderScopeChangeInputItem[] }
  | { ok: false; message: string } {
  const lines = parseLineList(raw)
  const items: ChangeOrderScopeChangeInputItem[] = []
  for (const line of lines) {
    const parts = line.split('|').map((part) => part.trim())
    const kind = asEnum(SCOPE_CHANGE_KINDS, parts[0]) as
      ScopeChangeKind | undefined
    if (!kind) {
      return {
        ok: false,
        message:
          'Each scope change line must start with added, modified, or removed.',
      }
    }
    const target = parts[1] ?? ''
    if (!target) {
      return {
        ok: false,
        message: 'Each scope change line requires a requirement ID or title.',
      }
    }
    const acceptance = parts[2]
      ? parts[2]
          .split(';')
          .map((item) => item.trim())
          .filter(Boolean)
      : []
    const isId = !/\s/.test(target) && /^(iss|req)_/i.test(target)
    items.push({
      kind,
      ...(isId ? { requirementId: target } : { title: target }),
      acceptance,
    })
  }
  return { ok: true, value: items }
}

export async function createDirectClientRequest(
  ctx: HostedWebContext,
  input: {
    billingCustomerId: string
    subject: string
    body: string
    requesterContactId?: string
    engagementId?: string
    projectId?: string
    classification?: string
  }
): Promise<ActionResult> {
  const billingCustomerId = input.billingCustomerId.trim()
  const subject = input.subject.trim()
  const body = input.body.trim()
  if (!billingCustomerId) {
    return failure('Select a customer for this request.')
  }
  if (!subject || !body) {
    return failure('Subject and description are required.')
  }

  const classification = asEnum(
    CLIENT_REQUEST_CLASSIFICATIONS,
    input.classification?.trim()
  ) as ClientRequestClassification | undefined
  if (input.classification?.trim() && !classification) {
    return failure('Invalid request classification.')
  }

  const payload: CreateClientRequestInput = {
    billingCustomerId,
    subject,
    body,
    ...(input.requesterContactId?.trim()
      ? { requesterContactId: input.requesterContactId.trim() }
      : {}),
    ...(input.engagementId?.trim()
      ? { engagementId: input.engagementId.trim() }
      : {}),
    ...(input.projectId?.trim() ? { projectId: input.projectId.trim() } : {}),
    ...(classification ? { classification } : {}),
  }

  return runCustomer(() =>
    ctx.client.clientRequests.create(ctx.organizationId, payload)
  )
}

export async function intakeCrmClientRequest(
  ctx: HostedWebContext,
  input: {
    crmRequestId: string
    billingCustomerId?: string
    engagementId?: string
    projectId?: string
    classification?: string
  }
): Promise<ActionResult> {
  const crmRequestId = input.crmRequestId.trim()
  if (!crmRequestId) {
    return failure('CRM request ID is required.')
  }

  const classification = asEnum(
    CLIENT_REQUEST_CLASSIFICATIONS,
    input.classification?.trim()
  ) as ClientRequestClassification | undefined
  if (input.classification?.trim() && !classification) {
    return failure('Invalid request classification.')
  }

  const payload: IntakeCrmRequestInput = {
    crmRequestId,
    ...(input.billingCustomerId?.trim()
      ? { billingCustomerId: input.billingCustomerId.trim() }
      : {}),
    ...(input.engagementId?.trim()
      ? { engagementId: input.engagementId.trim() }
      : {}),
    ...(input.projectId?.trim() ? { projectId: input.projectId.trim() } : {}),
    ...(classification ? { classification } : {}),
  }

  return runCustomer(() =>
    ctx.client.clientRequests.intakeFromCrm(ctx.organizationId, payload)
  )
}

export async function updateClientRequest(
  ctx: HostedWebContext,
  requestId: string,
  input: {
    subject?: string
    body?: string
    requesterContactId?: string
    engagementId?: string
    projectId?: string
    classification?: string
  }
): Promise<ActionResult> {
  const id = requestId.trim()
  if (!id) return failure('Request ID is required.')

  const classification = asEnum(
    CLIENT_REQUEST_CLASSIFICATIONS,
    input.classification?.trim()
  ) as ClientRequestClassification | undefined
  if (input.classification?.trim() && !classification) {
    return failure('Invalid request classification.')
  }

  const payload: UpdateClientRequestInput = {}
  if (input.subject?.trim()) payload.subject = input.subject.trim()
  if (input.body?.trim()) payload.body = input.body.trim()
  if (input.requesterContactId !== undefined) {
    payload.requesterContactId = input.requesterContactId.trim() || null
  }
  if (input.engagementId !== undefined) {
    payload.engagementId = input.engagementId.trim() || null
  }
  if (input.projectId !== undefined) {
    payload.projectId = input.projectId.trim() || null
  }
  if (classification) payload.classification = classification

  if (Object.keys(payload).length === 0) {
    return failure('Provide at least one request field to update.')
  }

  return runCustomer(() =>
    ctx.client.clientRequests.update(ctx.organizationId, id, payload)
  )
}

export async function decideClientRequestDisposition(
  ctx: HostedWebContext,
  requestId: string,
  input: {
    disposition: string
    duplicateOfId?: string
    changeOrderId?: string
    engagementId?: string
  }
): Promise<ActionResult> {
  const id = requestId.trim()
  if (!id) return failure('Request ID is required.')

  const disposition = asEnum(
    DECIDED_CLIENT_REQUEST_DISPOSITIONS,
    input.disposition.trim()
  ) as DecidedClientRequestDisposition | undefined
  if (!disposition) {
    return failure(
      'Select a valid human disposition decision (pending cannot be re-submitted).'
    )
  }

  const duplicateOfId = input.duplicateOfId?.trim() || undefined
  if (disposition === 'duplicate' && !duplicateOfId) {
    return failure('Duplicate disposition requires a canonical request ID.')
  }

  const changeOrderId =
    disposition === 'change_order'
      ? input.changeOrderId?.trim() || undefined
      : undefined
  const engagementId = input.engagementId?.trim() || undefined

  const payload: DecideClientRequestDispositionInput = {
    disposition,
    ...(disposition === 'duplicate' && duplicateOfId ? { duplicateOfId } : {}),
    ...(changeOrderId ? { changeOrderId } : {}),
    ...(engagementId ? { engagementId } : {}),
  }

  return runCustomer(() =>
    ctx.client.clientRequests.decideDisposition(ctx.organizationId, id, payload)
  )
}

export function runClientRequestTriage(
  ctx: HostedWebContext,
  requestId: string
): Promise<ActionResult> {
  const id = requestId.trim()
  if (!id) return Promise.resolve(failure('Request ID is required.'))
  return runCustomer(() =>
    ctx.client.clientRequests.runTriage(ctx.organizationId, id, {})
  )
}

export async function createScopeBaseline(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    requirementIssueIds?: string
    deliverables?: string
    exclusions?: string
    assumptions?: string
    quoteId?: string
  }
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')

  const requirementIssueIds = parseTokenList(input.requirementIssueIds)
  const deliverables = parseDeliverableLines(input.deliverables)
  const exclusions = parseLineList(input.exclusions)
  const assumptions = parseLineList(input.assumptions)
  const quoteId = input.quoteId?.trim() || undefined

  const payload: CreateScopeBaselineInput = {
    ...(requirementIssueIds.length > 0 ? { requirementIssueIds } : {}),
    ...(deliverables.length > 0 ? { deliverables } : {}),
    ...(exclusions.length > 0 ? { exclusions } : {}),
    ...(assumptions.length > 0 ? { assumptions } : {}),
    ...(quoteId ? { quoteId } : {}),
  }

  return runCustomer(() =>
    ctx.client.scopeBaselines.create(ctx.organizationId, id, payload)
  )
}

export async function createChangeOrder(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    fromBaselineId: string
    title: string
    issueIds?: string
    clientRequestIds?: string
    quoteId?: string
    scheduleImpact?: string
  }
): Promise<ActionResult> {
  const id = engagementId.trim()
  const fromBaselineId = input.fromBaselineId.trim()
  const title = input.title.trim()
  if (!id) return failure('Engagement ID is required.')
  if (!fromBaselineId) return failure('Select a starting scope baseline.')
  if (!title) return failure('Change order title is required.')

  const issueIds = parseTokenList(input.issueIds)
  const clientRequestIds = parseTokenList(input.clientRequestIds)
  const scheduleImpact = input.scheduleImpact?.trim()

  const payload: CreateChangeOrderForEngagementInput = {
    fromBaselineId,
    title,
    ...(issueIds.length > 0 ? { issueIds } : {}),
    ...(clientRequestIds.length > 0 ? { clientRequestIds } : {}),
    ...(input.quoteId?.trim() ? { quoteId: input.quoteId.trim() } : {}),
    ...(scheduleImpact ? { impact: { scheduleImpact } } : {}),
  }

  return runCustomer(() =>
    ctx.client.changeOrders.create(ctx.organizationId, id, payload)
  )
}

export async function updateChangeOrder(
  ctx: HostedWebContext,
  changeOrderId: string,
  input: {
    title?: string
    effortLow?: string
    effortHigh?: string
    scheduleImpact?: string
    quoteId?: string
    scopeChanges?: string
    risks?: string
    dependenciesOnClient?: string
    openQuestions?: string
  }
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return failure('Change order ID is required.')

  const payload: UpdateChangeOrderInput = {}
  if (input.title?.trim()) payload.title = input.title.trim()
  if (input.quoteId !== undefined) {
    payload.quoteId = input.quoteId.trim() || null
  }

  const hasImpactField =
    input.effortLow !== undefined ||
    input.effortHigh !== undefined ||
    input.scheduleImpact !== undefined ||
    input.scopeChanges !== undefined ||
    input.risks !== undefined ||
    input.dependenciesOnClient !== undefined ||
    input.openQuestions !== undefined

  if (hasImpactField) {
    const impact: NonNullable<UpdateChangeOrderInput['impact']> = {}

    if (input.effortLow !== undefined || input.effortHigh !== undefined) {
      const lowRaw = input.effortLow?.trim() ?? ''
      const highRaw = input.effortHigh?.trim() ?? ''
      if (lowRaw || highRaw) {
        if (!lowRaw || !highRaw) {
          return failure(
            'Provide both low and high effort hours, or clear both.'
          )
        }
        const low = Number(lowRaw)
        const high = Number(highRaw)
        if (
          !Number.isFinite(low) ||
          !Number.isFinite(high) ||
          low < 0 ||
          high < low
        ) {
          return failure(
            'Effort hours must be non-negative numbers with high >= low.'
          )
        }
        impact.effortEstimate = { low, high, unit: 'hours' }
      } else {
        impact.effortEstimate = null
      }
    }

    if (input.scheduleImpact !== undefined) {
      impact.scheduleImpact = input.scheduleImpact.trim() || 'unknown'
    }
    if (input.scopeChanges !== undefined) {
      const parsedScope = parseScopeChangeLines(input.scopeChanges)
      if (!parsedScope.ok) return failure(parsedScope.message)
      impact.scopeChanges = parsedScope.value
    }
    if (input.risks !== undefined) {
      impact.risks = parseLineList(input.risks)
    }
    if (input.dependenciesOnClient !== undefined) {
      impact.dependenciesOnClient = parseLineList(input.dependenciesOnClient)
    }
    if (input.openQuestions !== undefined) {
      impact.openQuestions = parseLineList(input.openQuestions)
    }
    payload.impact = impact
  }

  if (Object.keys(payload).length === 0) {
    return failure('Provide at least one change order field to update.')
  }

  return runCustomer(() =>
    ctx.client.changeOrders.update(ctx.organizationId, id, payload)
  )
}

export async function transitionChangeOrder(
  ctx: HostedWebContext,
  changeOrderId: string,
  statusRaw: string
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return failure('Change order ID is required.')
  const status = asEnum(CHANGE_ORDER_STATUSES, statusRaw.trim()) as
    ChangeOrderStatus | undefined
  if (!status) return failure('Invalid target change order status.')
  return runCustomer(() =>
    ctx.client.changeOrders.transition(ctx.organizationId, id, {
      status,
    })
  )
}

export async function linkChangeOrderIssues(
  ctx: HostedWebContext,
  changeOrderId: string,
  input: { issueIds: string; mode?: string }
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return failure('Change order ID is required.')
  const mode = input.mode?.trim() === 'replace' ? 'replace' : 'add'
  const issueIds = parseTokenList(input.issueIds)
  if (mode === 'add' && issueIds.length === 0) {
    return failure('Enter at least one issue ID to link.')
  }
  return runCustomer(() =>
    ctx.client.changeOrders.linkIssues(ctx.organizationId, id, {
      issueIds,
      mode,
    })
  )
}

export async function createChangeOrderQuote(
  ctx: HostedWebContext,
  changeOrderId: string,
  input: {
    description?: string
    quantity?: string
    unitAmount?: string
    currency?: string
    priceId?: string
    itemId?: string
    notes?: string
    terms?: string
    replace?: boolean
  }
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return failure('Change order ID is required.')

  const description = input.description?.trim()
  const priceId = input.priceId?.trim()
  const itemId = input.itemId?.trim()
  const unitAmountRaw = input.unitAmount?.trim()
  const quantityRaw = input.quantity?.trim()

  if (!description && !priceId && !itemId) {
    return failure('Provide a line description, price ID, or item ID.')
  }
  if (!priceId && !unitAmountRaw) {
    return failure('Provide a unit amount (or a Billing price ID).')
  }

  let quantity = 1
  if (quantityRaw) {
    const parsedQuantity = Number(quantityRaw)
    if (!Number.isInteger(parsedQuantity) || parsedQuantity < 1) {
      return failure('Quantity must be a positive whole number.')
    }
    quantity = parsedQuantity
  }

  let unitAmount: string | undefined
  if (unitAmountRaw) {
    if (!/^(0|[1-9]\d*)$/.test(unitAmountRaw)) {
      return failure(
        'Unit amount must be a non-negative integer minor-unit amount.'
      )
    }
    unitAmount = unitAmountRaw
  }

  const currency = normalizeCurrency(input.currency)
  if (!currency.ok) return failure(currency.message)

  const line: BillingQuoteLineInput = {
    ...(description ? { description } : {}),
    ...(priceId ? { priceId } : {}),
    ...(itemId ? { itemId } : {}),
    quantity,
    ...(unitAmount !== undefined ? { unitAmount } : {}),
  }

  const payload: CreateChangeOrderQuoteInput = {
    lines: [line],
    ...(currency.value ? { currency: currency.value } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    ...(input.terms?.trim() ? { terms: input.terms.trim() } : {}),
    ...(input.replace ? { replace: true } : {}),
  }

  return runCustomer(() =>
    ctx.client.changeOrders.createQuote(ctx.organizationId, id, payload)
  )
}

export function runChangeOrderEstimate(
  ctx: HostedWebContext,
  changeOrderId: string
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return Promise.resolve(failure('Change order ID is required.'))
  return runCustomer(() =>
    ctx.client.changeOrders.runEstimate(ctx.organizationId, id, {})
  )
}

export async function promoteChangeOrderToBaseline(
  ctx: HostedWebContext,
  changeOrderId: string,
  input: {
    requirementIssueIds?: string
    removeIssueIds?: string
    deliverables?: string
    exclusions?: string
    assumptions?: string
    quoteId?: string
    linkChangeOrderApproval?: boolean
  }
): Promise<ActionResult> {
  const id = changeOrderId.trim()
  if (!id) return failure('Change order ID is required.')

  const requirementIssueIds = parseTokenList(input.requirementIssueIds)
  const removeIssueIds = parseTokenList(input.removeIssueIds)
  const deliverables = parseDeliverableLines(input.deliverables)
  const exclusions = parseLineList(input.exclusions)
  const assumptions = parseLineList(input.assumptions)
  const quoteId = input.quoteId?.trim() || undefined

  const payload: PromoteChangeOrderToBaselineInput = {
    ...(requirementIssueIds.length > 0 ? { requirementIssueIds } : {}),
    ...(removeIssueIds.length > 0 ? { removeIssueIds } : {}),
    ...(deliverables.length > 0 ? { deliverables } : {}),
    ...(exclusions.length > 0 ? { exclusions } : {}),
    ...(assumptions.length > 0 ? { assumptions } : {}),
    ...(quoteId ? { quoteId } : {}),
    ...(input.linkChangeOrderApproval !== undefined
      ? { linkChangeOrderApproval: input.linkChangeOrderApproval }
      : {}),
  }

  return runCustomer(() =>
    ctx.client.changeOrders.promoteBaseline(ctx.organizationId, id, payload)
  )
}

export async function requestApproval(
  ctx: HostedWebContext,
  input: {
    subjectType: string
    subjectId: string
    kind: string
    approverContactId?: string
    subjectHash?: string
  }
): Promise<ActionResult> {
  const subjectType = asEnum(
    APPROVAL_SUBJECT_TYPES,
    input.subjectType.trim()
  ) as ApprovalSubjectType | undefined
  const subjectId = input.subjectId.trim()
  const kind = asEnum(APPROVAL_KINDS, input.kind.trim()) as
    ApprovalKind | undefined

  if (!subjectType) return failure('Invalid approval subject type.')
  if (!subjectId) return failure('Approval subject ID is required.')
  if (!kind) return failure('Invalid approval kind.')

  const payload: CreateApprovalInput = {
    subjectType,
    subjectId,
    kind,
    ...(input.approverContactId?.trim()
      ? { approverContactId: input.approverContactId.trim() }
      : {}),
    ...(input.subjectHash?.trim()
      ? { subjectHash: input.subjectHash.trim() }
      : {}),
  }

  return runCustomer(() =>
    ctx.client.approvals.create(ctx.organizationId, payload)
  )
}

export async function createAgreement(
  ctx: HostedWebContext,
  input: {
    billingCustomerId: string
    engagementId: string
    type: string
    title: string
  }
): Promise<ActionResult> {
  const types = [
    'msa',
    'sow',
    'nda',
    'dpa',
    'amendment',
    'maintenance',
    'other',
  ] as const
  const type = asEnum(types, input.type) as AgreementType | undefined
  if (!type || !input.title.trim() || !input.billingCustomerId.trim())
    return failure('Customer, type and title are required.')
  return runCustomer(() =>
    ctx.client.agreements.create(ctx.organizationId, {
      billingCustomerId: input.billingCustomerId.trim(),
      title: input.title.trim(),
      type,
      ...(input.engagementId.trim()
        ? { engagementId: input.engagementId.trim() }
        : {}),
    })
  )
}

export async function createDocumentEntry(
  ctx: HostedWebContext,
  input: CreateDocumentEntryInput
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.documentRegister.create(ctx.organizationId, input)
  )
}

export async function updateDocumentEntry(
  ctx: HostedWebContext,
  id: string,
  input: {
    status: 'requested' | 'received' | 'draft' | 'approved' | 'final'
    required: boolean
  }
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.documentRegister.update(ctx.organizationId, id, input)
  )
}

export async function deleteDocumentEntry(
  ctx: HostedWebContext,
  id: string
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.documentRegister.delete(ctx.organizationId, id)
  )
}

export async function transitionAgreement(
  ctx: HostedWebContext,
  id: string,
  status: AgreementStatus
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.agreements.transition(ctx.organizationId, id, { status })
  )
}

export async function executeAgreement(
  ctx: HostedWebContext,
  id: string,
  sessionId: string
): Promise<ActionResult> {
  if (!id.trim() || !sessionId.trim())
    return failure('Select a signed PDF to execute the agreement.')
  try {
    const approval = await ctx.client.approvals.create(ctx.organizationId, {
      subjectType: 'agreement',
      subjectId: id,
      kind: 'internal',
      sessionId,
    })
    if (approval.error) return failure(customerErrorMessage(approval.error))
    const decision = await ctx.client.approvals.decide(
      ctx.organizationId,
      approval.data.id,
      { decision: 'approved', method: 'upload' }
    )
    if (decision.error) return failure(customerErrorMessage(decision.error))
    return runCustomer(() =>
      ctx.client.agreements.execute(ctx.organizationId, id, { sessionId })
    )
  } catch (error) {
    return failure(customerErrorMessage(error))
  }
}

export async function acceptDeliverable(
  ctx: HostedWebContext,
  id: string,
  subjectHash: string,
  evidenceFileId: string
): Promise<ActionResult> {
  if (!id.trim() || !subjectHash.trim() || !evidenceFileId.trim())
    return failure('Upload acceptance evidence first.')
  try {
    const approval = await ctx.client.approvals.create(ctx.organizationId, {
      subjectType: 'deliverable',
      subjectId: id,
      kind: 'internal',
      subjectHash,
    })
    if (approval.error) return failure(customerErrorMessage(approval.error))
    return runCustomer(() =>
      ctx.client.approvals.decide(ctx.organizationId, approval.data.id, {
        decision: 'approved',
        method: 'upload',
        evidenceFileId,
      })
    )
  } catch (error) {
    return failure(customerErrorMessage(error))
  }
}

export async function transitionDeliverable(
  ctx: HostedWebContext,
  id: string,
  status: DeliverableStatus
): Promise<ActionResult> {
  return runCustomer(() =>
    ctx.client.deliverables.transition(ctx.organizationId, id, { status })
  )
}

export async function createDeliverable(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    projectId: string
    name: string
    description: string
    goalId: string
    releaseId: string
  }
): Promise<ActionResult> {
  if (!input.projectId.trim() || !input.name.trim())
    return failure('Project and name are required.')
  return runCustomer(() =>
    ctx.client.deliverables.create(ctx.organizationId, engagementId, {
      projectId: input.projectId.trim(),
      name: input.name.trim(),
      description: input.description.trim(),
      ...(input.goalId.trim() ? { goalId: input.goalId.trim() } : {}),
      ...(input.releaseId.trim() ? { releaseId: input.releaseId.trim() } : {}),
    })
  )
}

export async function decideApproval(
  ctx: HostedWebContext,
  approvalId: string,
  input: {
    decision: string
    method: string
    exceptions?: string
    evidenceFileId?: string
    approverContactId?: string
  }
): Promise<ActionResult> {
  const id = approvalId.trim()
  if (!id) return failure('Approval ID is required.')

  const decision = asEnum(
    APPROVAL_TERMINAL_DECISIONS,
    input.decision.trim()
  ) as ApprovalTerminalDecision | undefined
  if (!decision) {
    return failure('Select approved, rejected, or conditional.')
  }

  const rawMethod = input.method.trim()
  if (rawMethod === 'portal') {
    return failure(
      'Portal self-approval is not available pre-Phase 05. Use upload, email, or in-person.'
    )
  }
  const method = asEnum(INTERNAL_APPROVAL_METHODS, rawMethod) as
    InternalApprovalMethod | undefined
  if (!method) {
    return failure('Select upload, email, or in-person as the approval method.')
  }

  const exceptions = input.exceptions?.trim() || undefined
  if (decision === 'conditional' && !exceptions) {
    return failure('Conditional approvals require stating exceptions.')
  }

  const payload: DecideApprovalInput = {
    decision,
    method,
    ...(decision === 'conditional' && exceptions ? { exceptions } : {}),
    ...(input.evidenceFileId?.trim()
      ? { evidenceFileId: input.evidenceFileId.trim() }
      : {}),
    ...(input.approverContactId?.trim()
      ? { approverContactId: input.approverContactId.trim() }
      : {}),
  }

  return runCustomer(() =>
    ctx.client.approvals.decide(ctx.organizationId, id, payload)
  )
}

export async function initializeHandoverChecklistAction(
  ctx: HostedWebContext,
  engagementId: string
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')
  return runCustomer(() =>
    ctx.client.handover.initializeChecklist(ctx.organizationId, id, {})
  )
}

export async function createHandoverItemAction(
  ctx: HostedWebContext,
  engagementId: string,
  input: {
    category: string
    title: string
    status?: string
    required?: boolean
    vaultPointer?: string
    documentationUrl?: string
    projectsDocId?: string
    storageFileId?: string
    notes?: string
  }
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')

  const category = asEnum(
    HANDOVER_CHECKLIST_CATEGORIES,
    input.category.trim()
  ) as HandoverChecklistCategory | undefined
  if (!category) return failure('Select a valid handover checklist category.')

  const title = input.title.trim()
  if (!title) return failure('Checklist item title is required.')

  const rawStatus = input.status?.trim()
  const status = asEnum(HANDOVER_CHECKLIST_STATUSES, rawStatus) as
    HandoverChecklistStatus | undefined
  if (rawStatus && !status) {
    return failure('Select a valid handover item status.')
  }

  const vaultPointer = input.vaultPointer?.trim() || null
  const documentationUrl = input.documentationUrl?.trim() || null
  const projectsDocId = input.projectsDocId?.trim() || null
  const storageFileId = input.storageFileId?.trim() || null
  const notes = input.notes?.trim() || null

  const security = validateHandoverItemSecurity({
    category,
    title,
    notes,
    vaultPointer,
    documentationUrl,
    projectsDocId,
    storageFileId,
  })
  if (!security.ok) {
    return failure(security.description)
  }

  const payload: CreateHandoverItemInput = {
    category,
    title,
    ...(status ? { status } : {}),
    ...(input.required !== undefined ? { required: input.required } : {}),
    ...(vaultPointer ? { vaultPointer } : {}),
    ...(documentationUrl ? { documentationUrl } : {}),
    ...(projectsDocId ? { projectsDocId } : {}),
    ...(storageFileId ? { storageFileId } : {}),
    ...(notes ? { notes } : {}),
  }

  const parsed = createHandoverItemSchema.safeParse(payload)
  if (!parsed.success) {
    return failure(
      parsed.error.issues[0]?.message ?? 'Invalid handover checklist item.'
    )
  }

  return runCustomer(() =>
    ctx.client.handover.createItem(ctx.organizationId, id, parsed.data, {
      actorUserId: ctx.userId,
    })
  )
}

export async function updateHandoverItemAction(
  ctx: HostedWebContext,
  itemId: string,
  input: {
    category?: string
    title?: string
    status?: string
    required?: boolean
    vaultPointer?: string | null
    documentationUrl?: string | null
    projectsDocId?: string | null
    storageFileId?: string | null
    notes?: string | null
  }
): Promise<ActionResult> {
  const id = itemId.trim()
  if (!id) return failure('Checklist item ID is required.')

  const payload: UpdateHandoverItemInput = {}

  if (input.category !== undefined) {
    const category = asEnum(
      HANDOVER_CHECKLIST_CATEGORIES,
      input.category.trim()
    ) as HandoverChecklistCategory | undefined
    if (!category) {
      return failure('Select a valid handover checklist category.')
    }
    payload.category = category
  }

  if (input.title !== undefined) {
    const title = input.title.trim()
    if (!title) return failure('Checklist item title is required.')
    payload.title = title
  }

  if (input.status !== undefined) {
    const status = asEnum(HANDOVER_CHECKLIST_STATUSES, input.status.trim()) as
      HandoverChecklistStatus | undefined
    if (!status) return failure('Select a valid handover item status.')
    payload.status = status
  }

  if (input.required !== undefined) {
    payload.required = input.required
  }

  if (input.vaultPointer !== undefined) {
    payload.vaultPointer = input.vaultPointer?.trim() || null
  }

  if (input.documentationUrl !== undefined) {
    payload.documentationUrl = input.documentationUrl?.trim() || null
  }

  if (input.projectsDocId !== undefined) {
    payload.projectsDocId = input.projectsDocId?.trim() || null
  }

  if (input.storageFileId !== undefined) {
    payload.storageFileId = input.storageFileId?.trim() || null
  }

  if (input.notes !== undefined) {
    payload.notes = input.notes?.trim() || null
  }

  if (Object.keys(payload).length === 0) {
    return failure('Provide at least one handover item field to update.')
  }

  const parsed = updateHandoverItemSchema.safeParse(payload)
  if (!parsed.success) {
    return failure(
      parsed.error.issues[0]?.message ?? 'Invalid handover item update.'
    )
  }

  return runCustomer(() =>
    ctx.client.handover.updateItem(ctx.organizationId, id, parsed.data, {
      actorUserId: ctx.userId,
    })
  )
}

export async function deleteHandoverItemAction(
  ctx: HostedWebContext,
  itemId: string
): Promise<ActionResult> {
  const id = itemId.trim()
  if (!id) return failure('Checklist item ID is required.')
  return runCustomer(() =>
    ctx.client.handover.deleteItem(ctx.organizationId, id, {
      actorUserId: ctx.userId,
    })
  )
}

export async function requestHandoverApprovalAction(
  ctx: HostedWebContext,
  input: {
    engagementId: string
    handoverHash: string
    kind?: string
    approverContactId?: string
  }
): Promise<ActionResult> {
  const engagementId = input.engagementId.trim()
  const handoverHash = input.handoverHash.trim()
  if (!engagementId) return failure('Engagement ID is required.')
  if (!handoverHash) {
    return failure(
      'Initialize or add handover checklist items before requesting approval.'
    )
  }

  return requestApproval(ctx, {
    subjectType: 'handover',
    subjectId: engagementId,
    subjectHash: handoverHash,
    kind: input.kind?.trim() || 'internal',
    approverContactId: input.approverContactId,
  })
}

export async function decideHandoverApprovalAction(
  ctx: HostedWebContext,
  approvalId: string,
  input: {
    decision: string
    method: string
    exceptions?: string
    evidenceFileId?: string
    approverContactId?: string
  }
): Promise<ActionResult> {
  return decideApproval(ctx, approvalId, input)
}

function formatNamedBlockers(entries: unknown, label: string): string | null {
  if (!Array.isArray(entries) || entries.length === 0) return null
  const names = entries
    .map((entry) => {
      if (!entry || typeof entry !== 'object') return null
      const record = entry as { title?: unknown; name?: unknown }
      const value =
        typeof record.title === 'string' && record.title.trim()
          ? record.title.trim()
          : typeof record.name === 'string' && record.name.trim()
            ? record.name.trim()
            : null
      return value
    })
    .filter((name): name is string => name !== null)
  return names.length > 0 ? `${label}: ${names.join(', ')}` : null
}

function formatCloseBlockerDetails(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('details' in error)) {
    return null
  }
  const details = (error as { details?: unknown }).details
  if (!details || typeof details !== 'object') return null

  const parts: string[] = []
  const reasons = (details as { blockingReasons?: unknown }).blockingReasons
  if (Array.isArray(reasons) && reasons.length > 0) {
    const messages = reasons
      .map((entry) => {
        if (!entry || typeof entry !== 'object') return null
        const msg = (entry as { message?: unknown }).message
        return typeof msg === 'string' && msg.trim() ? msg.trim() : null
      })
      .filter((msg): msg is string => msg !== null)
    if (messages.length > 0) {
      parts.push(...messages)
    }
  }

  const deliverablesSummary = formatNamedBlockers(
    (details as { unacceptedDeliverables?: unknown }).unacceptedDeliverables,
    'Unaccepted deliverables'
  )
  if (deliverablesSummary) parts.push(deliverablesSummary)

  const handoverSummary = formatNamedBlockers(
    (details as { incompleteRequiredHandoverItems?: unknown })
      .incompleteRequiredHandoverItems,
    'Incomplete required handover items'
  )
  if (handoverSummary) parts.push(handoverSummary)

  return parts.length > 0 ? parts.join('; ') : null
}

function formatCloseEngagementError(error: unknown): string {
  const base = customerErrorMessage(error)
  const blockerDetails = formatCloseBlockerDetails(error)
  if (blockerDetails && !base.includes(blockerDetails)) {
    return `${base} Blocking reasons: ${blockerDetails}`
  }
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code
    if (
      code === 'projects/customers-pending-requests' &&
      base === 'The data could not be loaded.'
    ) {
      return 'Cannot close engagement: pending client requests remain.'
    }
    if (
      code === 'projects/customers-unaccepted-deliverables' &&
      base === 'The data could not be loaded.'
    ) {
      return 'Cannot close engagement: unaccepted deliverables remain.'
    }
    if (
      code === 'projects/customers-handover-incomplete' &&
      base === 'The data could not be loaded.'
    ) {
      return 'Cannot close engagement: required handover items remain incomplete.'
    }
  }
  return base
}

export async function closeEngagementAction(
  ctx: HostedWebContext,
  engagementId: string
): Promise<ActionResult> {
  const id = engagementId.trim()
  if (!id) return failure('Engagement ID is required.')

  try {
    const res = await ctx.client.engagements.transition(
      ctx.organizationId,
      id,
      { status: 'closed' }
    )
    return res.error ? failure(formatCloseEngagementError(res.error)) : OK
  } catch (error) {
    return failure(formatCloseEngagementError(error))
  }
}
