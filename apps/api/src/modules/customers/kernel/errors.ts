import type { HttpStatusCode } from '@876/projects/shared/core/index'

export type { HttpStatusCode }

/**
 * Error catalog for `@876/projects-customers`. Shares the Projects error
 * envelope (`code`, `message`, `httpStatus`, optional `param`/`description`/`details`)
 * and defines Customers-specific `projects/customers-*` domain codes.
 */
export const PROJECTS_ERRORS = {
  'projects/billing-unavailable': {
    message: 'The billing service is currently unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/customers-ai-invalid-output': {
    message: 'The AI service returned an invalid response.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/customers-ai-unavailable': {
    message: 'The AI service is currently unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/customers-approval-already-decided': {
    message: 'This approval has already been decided.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-approval-hash-mismatch': {
    message: 'The subject has changed since this approval was requested.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-approval-not-allowed': {
    message: 'This credential is not allowed to decide this approval.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/customers-approval-not-found': {
    message: 'The approval record could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-approval-subject-not-found': {
    message: 'The approval subject could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-baseline-immutable': {
    message: 'An approved scope baseline is immutable and cannot be modified.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-baseline-not-found': {
    message: 'The scope baseline could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-baseline-required': {
    message:
      'An engagement cannot become active without an approved scope baseline.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-billing-not-configured': {
    message: 'This deployment does not have a Billing customer directory configured.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/customers-billing-customer-not-found': {
    message: 'The Billing customer could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-billing-project-conflict': {
    message:
      'This Billing project is invalid for the customer or already linked to another engagement.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-billing-project-required': {
    message:
      'A billable engagement must reference a Billing project before moving to this status.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-change-order-invalid-transition': {
    message: 'This change order cannot move from its current status.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-change-order-not-found': {
    message: 'The change order could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-change-order-unapproved': {
    message:
      'Issues linked to an unapproved change order cannot be delegated to agents.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-contact-access-conflict': {
    message: 'This contact already has live access to that scope.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-contact-access-invalid-scope': {
    message:
      'The access scope does not belong to the contact customer.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-contact-access-not-found': {
    message: 'The contact access record could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-mailer-unavailable': {
    message: 'The sign-in link could not be sent.',
    httpStatus: 503 as HttpStatusCode,
  },
  'projects/customers-portal-forbidden': {
    message: 'This contact is not allowed to do that.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/customers-portal-link-invalid': {
    message: 'This sign-in link is invalid, expired or already used.',
    httpStatus: 410 as HttpStatusCode,
  },
  'projects/customers-portal-link-rate-limited': {
    message: 'Too many sign-in links were requested. Try again later.',
    httpStatus: 429 as HttpStatusCode,
  },
  'projects/customers-portal-session-required': {
    message: 'A valid portal session is required.',
    httpStatus: 401 as HttpStatusCode,
  },
  'projects/customers-conflict': {
    message: 'The requested change conflicts with an existing Customers record.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-contact-not-found': {
    message: 'The Billing contact could not be found for this customer.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-crm-request-not-found': {
    message: 'The CRM request could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-crm-unavailable': {
    message: 'The CRM service is currently unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/customers-engagement-not-found': {
    message: 'The engagement could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-engagement-project-conflict': {
    message: 'This project is already linked to the engagement.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-engagement-project-not-found': {
    message: 'This project is not linked to the engagement.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-handover-incomplete': {
    message:
      'An engagement cannot be closed while required handover checklist items are incomplete.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-handover-item-not-found': {
    message: 'The handover checklist item could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-invalid-disposition': {
    message:
      'The client request disposition is invalid for its current state or references.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-invalid-transition': {
    message: 'This engagement cannot move from its current status.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-invalid-vault-pointer': {
    message:
      'Handover credential items must reference a valid vault pointer and never store raw secrets or document references.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-unaccepted-deliverables': {
    message:
      'An engagement cannot be closed while any deliverable has not been accepted.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-issue-not-found': {
    message: 'The issue could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-link-conflict': {
    message: 'This customer is already linked to the project.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-primary-conflict': {
    message: 'This project already has a primary customer.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-link-not-found': {
    message: 'The customer project link could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-not-found': {
    message: 'The requested Customers resource could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-pending-requests': {
    message:
      'An engagement cannot be closed while it has open requests with pending disposition.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-project-not-found': {
    message: 'The project could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-quote-conflict': {
    message:
      'A Billing quote conflict prevents this change order operation.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-request-conflict': {
    message: 'This client request conflicts with an existing record.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-request-not-found': {
    message: 'The client request could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-agreement-executed-file-required': {
    message:
      'An executed agreement requires a stored executed file and SHA-256 hash.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-agreement-immutable': {
    message:
      'Executed agreements are immutable; create an amendment instead.',
    httpStatus: 409 as HttpStatusCode,
  },
  'projects/customers-agreement-invalid-transition': {
    message: 'The requested agreement status transition is not permitted.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-agreement-not-found': {
    message: 'The agreement could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-agreement-parent-not-found': {
    message: 'The referenced parent agreement could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-deliverable-approval-required': {
    message:
      'Accepting a deliverable requires a matching granted approval record.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-deliverable-goal-mismatch': {
    message:
      'The referenced goal does not belong to the deliverable project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-deliverable-invalid-transition': {
    message: 'The requested deliverable status transition is not permitted.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-deliverable-not-found': {
    message: 'The deliverable could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-deliverable-release-mismatch': {
    message:
      'The referenced release does not belong to the deliverable project.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-document-audience-forbidden': {
    message:
      'The requested storage caller is not permitted for this document audience.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/customers-document-entry-invalid-reference': {
    message:
      'The document register entry references a non-existent or invalid subject or document.',
    httpStatus: 422 as HttpStatusCode,
  },
  'projects/customers-document-entry-not-found': {
    message: 'The document register entry could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/customers-documents-unavailable': {
    message: 'The Documents service is unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/customers-storage-unavailable': {
    message: 'The Storage service is unavailable.',
    httpStatus: 502 as HttpStatusCode,
  },
  'projects/forbidden': {
    message: 'This credential does not have permission for that operation.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/internal-error': {
    message: 'Something went wrong. Please try again.',
    httpStatus: 500 as HttpStatusCode,
  },
  'projects/invalid-request': {
    message: 'The request could not be processed.',
    httpStatus: 400 as HttpStatusCode,
  },
  'projects/module-disabled': {
    message: 'This module is not enabled for the organization.',
    httpStatus: 403 as HttpStatusCode,
  },
  'projects/not-found': {
    message: 'Not found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/project-not-found': {
    message: 'The project could not be found.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/tenant-not-found': {
    message: 'This organization does not have a 876 Projects workspace.',
    httpStatus: 404 as HttpStatusCode,
  },
  'projects/unauthorized': {
    message: 'This request is missing valid credentials.',
    httpStatus: 401 as HttpStatusCode,
  },
} as const satisfies Record<
  string,
  { message: string; httpStatus: HttpStatusCode }
>

export type ProjectsErrorCode = keyof typeof PROJECTS_ERRORS

export type ProjectsError = {
  code: ProjectsErrorCode
  message: string
  httpStatus: HttpStatusCode
  description?: string
  param?: string
  details?: Record<string, unknown>
}

export type ErrorOptions = {
  param?: string
  description?: string
  details?: Record<string, unknown>
}

export function getError(
  code: ProjectsErrorCode,
  options?: ErrorOptions
): ProjectsError {
  const definition = PROJECTS_ERRORS[code]
  return {
    code,
    message: definition.message,
    httpStatus: definition.httpStatus,
    ...(options?.param ? { param: options.param } : {}),
    ...(options?.description ? { description: options.description } : {}),
    ...(options?.details ? { details: options.details } : {}),
  }
}

export function isProjectsError(value: unknown): value is ProjectsError {
  return (
    typeof value === 'object' &&
    value !== null &&
    'code' in value &&
    typeof (value as Record<string, unknown>).code === 'string' &&
    'message' in value &&
    typeof (value as Record<string, unknown>).message === 'string' &&
    'httpStatus' in value &&
    typeof (value as Record<string, unknown>).httpStatus === 'number'
  )
}
