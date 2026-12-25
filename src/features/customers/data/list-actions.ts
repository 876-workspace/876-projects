'use server'

import {
  documentAudienceSchema,
  documentStatusSchema,
  documentSubjectTypeSchema,
  type AgreementUploadSession,
} from '@876/projects/customers'

import { requireProjectsContext } from '@/lib/auth/require-projects-context'

import { resolveActionClient } from './action-client.js'
import {
  createAgreement,
  createDirectClientRequest,
  createDocumentEntry,
  createEngagement,
  decideApproval,
  deleteDocumentEntry,
  executeAgreement,
  intakeCrmClientRequest,
  requestApproval,
  transitionAgreement,
  updateDocumentEntry,
  type ActionResult,
} from './actions.js'
import type { HostedWebContext } from './context.js'
import { customerErrorMessage } from './loaders.js'

/*
 * What the customer lists can change. The person and the organization always
 * come from the session, and every change needs the right to edit projects.
 */

const text = (form: FormData, name: string) => {
  const value = form.get(name)
  return typeof value === 'string' ? value : ''
}
const optional = (form: FormData, name: string) => text(form, name) || undefined

const refuse = (message: string): ActionResult => ({ ok: false, message })

async function actionContext() {
  const { orgId, userId } = await requireProjectsContext()
  return resolveActionClient(orgId, userId)
}

async function run(
  body: (context: HostedWebContext) => Promise<ActionResult>
): Promise<ActionResult> {
  const context = await actionContext()
  return context
    ? body(context)
    : refuse('Your account changed. Reload the page and try again.')
}

export async function addEngagement(form: FormData): Promise<ActionResult> {
  return run((context) =>
    createEngagement(context, {
      billingCustomerId: text(form, 'billingCustomerId'),
      name: text(form, 'name'),
      type: optional(form, 'type'),
      status: optional(form, 'status'),
      ownerUserId: optional(form, 'ownerUserId'),
      primaryContactId: optional(form, 'primaryContactId'),
      projectId: optional(form, 'projectId'),
      projectRole: optional(form, 'projectRole'),
      billingBasis: optional(form, 'billingBasis'),
      currency: optional(form, 'currency'),
      startsAt: optional(form, 'startsAt'),
      targetEndAt: optional(form, 'targetEndAt'),
      warrantyEndsAt: optional(form, 'warrantyEndsAt'),
      coverageNotes: optional(form, 'coverageNotes'),
    })
  )
}

export async function addClientRequest(form: FormData): Promise<ActionResult> {
  return run((context) =>
    createDirectClientRequest(context, {
      billingCustomerId: text(form, 'billingCustomerId'),
      subject: text(form, 'subject'),
      body: text(form, 'body'),
      requesterContactId: optional(form, 'requesterContactId'),
      engagementId: optional(form, 'engagementId'),
      projectId: optional(form, 'projectId'),
      classification: optional(form, 'classification'),
    })
  )
}

export async function importCrmRequest(form: FormData): Promise<ActionResult> {
  return run((context) =>
    intakeCrmClientRequest(context, {
      crmRequestId: text(form, 'crmRequestId'),
      billingCustomerId: optional(form, 'billingCustomerId'),
      engagementId: optional(form, 'engagementId'),
      projectId: optional(form, 'projectId'),
      classification: optional(form, 'classification'),
    })
  )
}

export async function addApproval(form: FormData): Promise<ActionResult> {
  return run((context) =>
    requestApproval(context, {
      subjectType: text(form, 'subjectType'),
      subjectId: text(form, 'subjectId'),
      kind: text(form, 'kind'),
      approverContactId: optional(form, 'approverContactId'),
    })
  )
}

export async function recordDecision(
  approvalId: string,
  form: FormData
): Promise<ActionResult> {
  return run((context) =>
    decideApproval(context, approvalId, {
      decision: text(form, 'decision'),
      method: text(form, 'method'),
      exceptions: optional(form, 'exceptions'),
      evidenceFileId: optional(form, 'evidenceFileId'),
      approverContactId: optional(form, 'approverContactId'),
    })
  )
}

export async function addAgreement(form: FormData): Promise<ActionResult> {
  return run((context) =>
    createAgreement(context, {
      billingCustomerId: text(form, 'billingCustomerId'),
      engagementId: text(form, 'engagementId'),
      type: text(form, 'type'),
      title: text(form, 'title'),
    })
  )
}

/** The steps a person takes by hand; signing goes through its own upload. */
const AGREEMENT_STEPS = [
  'internal_review',
  'sent',
  'superseded',
  'expired',
  'terminated',
] as const

export async function moveAgreement(
  agreementId: string,
  status: string
): Promise<ActionResult> {
  const step = AGREEMENT_STEPS.find((value) => value === status)
  if (!step) return refuse('Choose a status.')
  return run((context) => transitionAgreement(context, agreementId, step))
}

/** Where to send an agreement's signed copy. */
export async function startAgreementUpload(
  agreementId: string,
  file: { name: string; size: number }
): Promise<
  { ok: true; session: AgreementUploadSession } | { ok: false; message: string }
> {
  const context = await actionContext()
  if (!context)
    return {
      ok: false,
      message: 'Your account changed. Reload the page and try again.',
    }
  try {
    const result = await context.client.agreements.upload(
      context.organizationId,
      agreementId,
      {
        fileName: file.name,
        contentType: 'application/pdf',
        sizeBytes: file.size,
      }
    )
    return result.error
      ? { ok: false, message: customerErrorMessage(result.error) }
      : { ok: true, session: result.data }
  } catch (error) {
    return { ok: false, message: customerErrorMessage(error) }
  }
}

export async function signAgreement(
  agreementId: string,
  sessionId: string
): Promise<ActionResult> {
  return run((context) => executeAgreement(context, agreementId, sessionId))
}

export async function addCustomerDocument(
  form: FormData
): Promise<ActionResult> {
  const subjectType = documentSubjectTypeSchema.safeParse(
    form.get('subjectType')
  )
  const subjectId = text(form, 'subjectId').trim()
  const audience = documentAudienceSchema.safeParse(form.get('audience'))
  if (!subjectType.success || !subjectId)
    return refuse('Choose the record the document belongs to.')
  if (!audience.success) return refuse('Choose who may see the document.')
  return run((context) =>
    createDocumentEntry(context, {
      subjectType: subjectType.data,
      subjectId,
      title: text(form, 'title').trim(),
      docType: text(form, 'docType').trim(),
      vaultPointer: optional(form, 'vaultPointer') ?? null,
      storageFileId: optional(form, 'storageFileId') ?? null,
      projectsDocId: optional(form, 'projectsDocId') ?? null,
      required: form.has('required'),
      audience: audience.data,
    })
  )
}

export async function changeCustomerDocument(
  documentId: string,
  form: FormData
): Promise<ActionResult> {
  const status = documentStatusSchema.safeParse(form.get('status'))
  if (!status.success) return refuse('Choose a status.')
  return run((context) =>
    updateDocumentEntry(context, documentId, {
      status: status.data,
      required: form.has('required'),
    })
  )
}

export async function removeCustomerDocument(
  documentId: string
): Promise<ActionResult> {
  return run((context) => deleteDocumentEntry(context, documentId))
}
