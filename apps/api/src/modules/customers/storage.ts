import { getError, type ErrorOptions } from './kernel/errors.js'
import type { ServiceResult } from './kernel/result.js'

export const PROJECTS_CUSTOMERS_SOURCE_APP_ID = '876-projects'

export const CUSTOMER_UPLOAD_ROUTE_KEYS = [
  'projects.customerAgreement',
  'projects.customerClientDocument',
  'projects.customerInternalDocument',
  'projects.customerRestrictedDocument',
  'projects.customerEvidence',
  'projects.customerProposalPdf',
] as const

export type CustomerUploadRouteKey = (typeof CUSTOMER_UPLOAD_ROUTE_KEYS)[number]

export type CustomerDocumentAudience = 'internal' | 'client' | 'restricted'

export type CustomerUploadPurpose =
  | 'agreement'
  | 'client_document'
  | 'internal_document'
  | 'restricted_document'
  | 'evidence'
  | 'proposal_pdf'

export type CustomersStorageOwnerType = 'organization' | 'user' | 'platform'
export type CustomersStorageCategory = 'attachment'
export type CustomersStorageAudience = 'organization' | 'app'

export type CustomerUploadRoutePolicy = {
  routeKey: CustomerUploadRouteKey
  purpose: string
  ownerType: 'organization'
  category: CustomersStorageCategory
  storageAudience: CustomersStorageAudience
  retentionDays: number
  retentionPolicy: string
  maxSizeBytes: number
  documentAudiences: readonly CustomerDocumentAudience[]
}

const MB_25 = 25 * 1024 * 1024

export const CUSTOMER_UPLOAD_ROUTES = {
  agreement: 'projects.customerAgreement',
  clientDocument: 'projects.customerClientDocument',
  internalDocument: 'projects.customerInternalDocument',
  restrictedDocument: 'projects.customerRestrictedDocument',
  evidence: 'projects.customerEvidence',
  proposalPdf: 'projects.customerProposalPdf',
} as const satisfies Record<string, CustomerUploadRouteKey>

export const CUSTOMER_UPLOAD_ROUTE_POLICIES: Readonly<
  Record<CustomerUploadRouteKey, CustomerUploadRoutePolicy>
> = {
  'projects.customerAgreement': {
    routeKey: 'projects.customerAgreement',
    purpose: 'projects_customer_agreement',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'app',
    retentionDays: 2555,
    retentionPolicy: 'statutory_contract',
    maxSizeBytes: MB_25,
    documentAudiences: ['internal', 'client'],
  },
  'projects.customerClientDocument': {
    routeKey: 'projects.customerClientDocument',
    purpose: 'projects_customer_client_document',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'app',
    retentionDays: 2555,
    retentionPolicy: 'engagement_lifetime',
    maxSizeBytes: MB_25,
    documentAudiences: ['client'],
  },
  'projects.customerInternalDocument': {
    routeKey: 'projects.customerInternalDocument',
    purpose: 'projects_customer_internal_document',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'organization',
    retentionDays: 1095,
    retentionPolicy: 'internal_project',
    maxSizeBytes: MB_25,
    documentAudiences: ['internal'],
  },
  'projects.customerRestrictedDocument': {
    routeKey: 'projects.customerRestrictedDocument',
    purpose: 'projects_customer_restricted_document',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'app',
    retentionDays: 1095,
    retentionPolicy: 'restricted_delivery',
    maxSizeBytes: MB_25,
    documentAudiences: ['restricted'],
  },
  'projects.customerEvidence': {
    routeKey: 'projects.customerEvidence',
    purpose: 'projects_customer_evidence',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'app',
    retentionDays: 2555,
    retentionPolicy: 'acceptance_evidence',
    maxSizeBytes: MB_25,
    documentAudiences: ['internal', 'client'],
  },
  'projects.customerProposalPdf': {
    routeKey: 'projects.customerProposalPdf',
    purpose: 'projects_customer_proposal_pdf',
    ownerType: 'organization',
    category: 'attachment',
    storageAudience: 'app',
    retentionDays: 2555,
    retentionPolicy: 'engagement_lifetime',
    maxSizeBytes: MB_25,
    documentAudiences: ['internal', 'client'],
  },
}

const AUDIENCE_ROUTE_MAP: Readonly<
  Record<CustomerDocumentAudience, CustomerUploadRouteKey>
> = {
  client: CUSTOMER_UPLOAD_ROUTES.clientDocument,
  internal: CUSTOMER_UPLOAD_ROUTES.internalDocument,
  restricted: CUSTOMER_UPLOAD_ROUTES.restrictedDocument,
}

const PURPOSE_ROUTE_MAP: Readonly<
  Record<CustomerUploadPurpose, CustomerUploadRouteKey>
> = {
  agreement: CUSTOMER_UPLOAD_ROUTES.agreement,
  client_document: CUSTOMER_UPLOAD_ROUTES.clientDocument,
  internal_document: CUSTOMER_UPLOAD_ROUTES.internalDocument,
  restricted_document: CUSTOMER_UPLOAD_ROUTES.restrictedDocument,
  evidence: CUSTOMER_UPLOAD_ROUTES.evidence,
  proposal_pdf: CUSTOMER_UPLOAD_ROUTES.proposalPdf,
}

export type CustomersStorageError = {
  code: string
  message: string
  param?: string
  detail?: unknown
}

export type CustomersStorageResult<T> =
  | { data: T; error: null }
  | { data: null; error: CustomersStorageError }

export type CustomersStorageFileCallerAssertion = {
  sourceAppId: string
  actorUserId?: string | undefined
  actorOrgId?: string | undefined
}

export type CustomersStorageUploadCreateParams = {
  route_key: string
  owner_type: CustomersStorageOwnerType
  owner_id: string
  actor_user_id: string
  source_app_id: string
  file_name: string
  content_type: string
  size_bytes: number
}

export type CustomersStorageUploadSession = {
  object: 'upload_session'
  id: string
  file_id: string
  upload_url: string
  expires_at: number
  method: 'PUT'
  upload_body: 'raw' | 'multipart'
  headers: Record<string, string>
}

export type CustomersStorageFile = {
  id: string
  status: string
  owner_type: string
  owner_id: string
  original_name: string
  content_type: string
  size_bytes: number
  sha256?: string | null
  object_identity?: string | null
  storage_key?: string
  category?: string
  audience?: string
  purpose?: string
  created_at?: number
}

export type CustomersStorageReadUrl = {
  url: string
  expires_at: number | null
  file_id?: string
}

export type CustomersStorageResourceLinkCreateParams = {
  file_id: string
  app_id: string
  resource_type: string
  resource_id: string
  relation: string
  owner_type: CustomersStorageOwnerType
  owner_id: string
  actor_user_id: string
}

export type CustomersStorageResourceLink = {
  id: string
  file_id: string
  app_id: string
  resource_type: string
  resource_id: string
  relation: string
  created_at: number
}

export type CustomersStorageResourceLinkListParams = {
  app_id: string
  resource_type: string
  resource_id: string
  relation?: string
}

export type CustomersStorageProvider = () => CustomersStorage | undefined

export type CustomersStorage = {
  uploads: {
    create(
      params: CustomersStorageUploadCreateParams
    ): Promise<CustomersStorageResult<CustomersStorageUploadSession>>
    complete(
      sessionId: string
    ): Promise<CustomersStorageResult<CustomersStorageFile>>
  }
  files: {
    verifyAgreement(fileId: string, caller: CustomersStorageFileCallerAssertion): Promise<CustomersStorageResult<{ sha256: string; object_identity: string; recorded_sha256: string; recorded_object_identity: string }>>
    retainAgreement(fileId: string, caller: CustomersStorageFileCallerAssertion): Promise<CustomersStorageResult<{ id: string }>>
    retrieve(
      fileId: string,
      caller: CustomersStorageFileCallerAssertion
    ): Promise<CustomersStorageResult<CustomersStorageFile>>
    createReadUrl(
      fileId: string,
      caller: CustomersStorageFileCallerAssertion,
      params?: { expires_in?: number }
    ): Promise<CustomersStorageResult<CustomersStorageReadUrl>>
  }
  resourceLinks: {
    create(
      params: CustomersStorageResourceLinkCreateParams,
      caller: CustomersStorageFileCallerAssertion
    ): Promise<CustomersStorageResult<CustomersStorageResourceLink>>
    list(
      params: CustomersStorageResourceLinkListParams,
      caller: CustomersStorageFileCallerAssertion
    ): Promise<
      CustomersStorageResult<{
        object: 'list'
        data: CustomersStorageResourceLink[]
      }>
    >
  }
}

export function selectCustomerDocumentUploadRoute(
  audience: CustomerDocumentAudience
): CustomerUploadRouteKey {
  return AUDIENCE_ROUTE_MAP[audience]
}

export function selectCustomerUploadRoute(
  purpose: CustomerUploadPurpose
): CustomerUploadRouteKey {
  return PURPOSE_ROUTE_MAP[purpose]
}

export function getCustomerUploadRoutePolicy(
  routeKey: CustomerUploadRouteKey
): CustomerUploadRoutePolicy {
  return CUSTOMER_UPLOAD_ROUTE_POLICIES[routeKey]
}

export function isAppArbitratedUploadRoute(
  routeKey: CustomerUploadRouteKey
): boolean {
  return CUSTOMER_UPLOAD_ROUTE_POLICIES[routeKey].storageAudience === 'app'
}

export function isCustomerUploadRouteKey(
  value: string
): value is CustomerUploadRouteKey {
  return value in CUSTOMER_UPLOAD_ROUTE_POLICIES
}

function forbiddenAudience(
  description: string,
  param?: string
): { data: null; error: ReturnType<typeof getError> } {
  return {
    data: null,
    error: getError('projects/customers-document-audience-forbidden', {
      description,
      ...(param ? { param } : {}),
    }),
  }
}

/**
 * Validates and normalizes caller assertions before accessing a Storage file.
 * Enforces D09 / plan §6 storage audience separation so a client-audience or
 * app-arbitrated file is NEVER requested via an organization-only assertion.
 */
export function validateCustomerFileReadCaller(input: {
  caller: CustomersStorageFileCallerAssertion
  audience?: CustomerDocumentAudience
  routeKey?: CustomerUploadRouteKey
}): ServiceResult<CustomersStorageFileCallerAssertion> {
  const sourceAppId = input.caller.sourceAppId.trim()
  const actorUserId = input.caller.actorUserId?.trim() || undefined
  const actorOrgId = input.caller.actorOrgId?.trim() || undefined

  if (!sourceAppId) {
    return forbiddenAudience(
      'Storage file access requires a non-empty sourceAppId caller assertion.',
      'sourceAppId'
    )
  }

  if (input.routeKey && input.audience) {
    const policy = CUSTOMER_UPLOAD_ROUTE_POLICIES[input.routeKey]
    if (!policy.documentAudiences.includes(input.audience)) {
      return forbiddenAudience(
        `Upload route "${input.routeKey}" cannot be used for "${input.audience}" audience documents.`,
        'routeKey'
      )
    }
  }

  const requiresAppArbitration =
    input.audience === 'client' ||
    input.audience === 'restricted' ||
    (input.routeKey !== undefined && isAppArbitratedUploadRoute(input.routeKey))

  if (requiresAppArbitration) {
    if (sourceAppId !== PROJECTS_CUSTOMERS_SOURCE_APP_ID) {
      return forbiddenAudience(
        `App-arbitrated customer files may only be accessed by the owning "${PROJECTS_CUSTOMERS_SOURCE_APP_ID}" source app.`,
        'sourceAppId'
      )
    }

    if (!actorUserId) {
      return forbiddenAudience(
        'Client-audience and app-arbitrated files cannot be read with an organization-only caller assertion.',
        'actorUserId'
      )
    }

    // Explicitly strip actorOrgId for app-arbitrated files so downstream calls
    // never fall back to an organization-wide signed URL path.
    return {
      data: {
        sourceAppId,
        actorUserId,
      },
      error: null,
    }
  }

  if (!actorUserId && !actorOrgId) {
    return forbiddenAudience(
      'Storage file access requires an authenticated actorUserId or actorOrgId.',
      'actorOrgId'
    )
  }

  return {
    data: {
      sourceAppId,
      ...(actorUserId ? { actorUserId } : {}),
      ...(actorOrgId ? { actorOrgId } : {}),
    },
    error: null,
  }
}

export function buildCustomerAppFileCaller(
  actorUserId: string,
  sourceAppId = PROJECTS_CUSTOMERS_SOURCE_APP_ID
): ServiceResult<CustomersStorageFileCallerAssertion> {
  return validateCustomerFileReadCaller({
    audience: 'client',
    caller: {
      sourceAppId,
      actorUserId,
    },
  })
}

function mapStorageError(error: CustomersStorageError) {
  const normalizedCode = error.code.toLowerCase()
  const options: ErrorOptions = {
    description: error.message,
    ...(error.param ? { param: error.param } : {}),
    details: {
      storageCode: error.code,
      ...(error.detail !== undefined ? { detail: error.detail } : {}),
    },
  }

  if (
    normalizedCode.includes('forbidden') ||
    normalizedCode.includes('audience')
  ) {
    return getError('projects/customers-document-audience-forbidden', options)
  }

  if (normalizedCode.includes('not_found') || normalizedCode.includes('not-found')) {
    return getError('projects/not-found', options)
  }

  if (
    normalizedCode.includes('invalid') ||
    normalizedCode.includes('validation') ||
    normalizedCode.includes('content_type') ||
    normalizedCode.includes('size')
  ) {
    return getError('projects/invalid-request', options)
  }

  return getError('projects/customers-storage-unavailable', options)
}

function storageUnavailableError(err: unknown) {
  const message =
    err instanceof Error ? err.message : 'Storage request failed unexpectedly.'
  return getError('projects/customers-storage-unavailable', {
    description: message,
  })
}

export async function createCustomerUploadSession(
  storage: CustomersStorage | undefined,
  params: CustomersStorageUploadCreateParams & {
    audience?: CustomerDocumentAudience
  }
): Promise<ServiceResult<CustomersStorageUploadSession>> {
  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  if (isCustomerUploadRouteKey(params.route_key) && params.audience) {
    const policy = CUSTOMER_UPLOAD_ROUTE_POLICIES[params.route_key]
    if (!policy.documentAudiences.includes(params.audience)) {
      return forbiddenAudience(
        `Upload route "${params.route_key}" cannot be used for "${params.audience}" audience documents.`,
        'route_key'
      )
    }
  }

  const { audience: _audience, ...uploadParams } = params

  try {
    const result = await storage.uploads.create(uploadParams)
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}

export async function completeCustomerUploadSession(
  storage: CustomersStorage | undefined,
  sessionId: string
): Promise<ServiceResult<CustomersStorageFile>> {
  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  try {
    const result = await storage.uploads.complete(sessionId)
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}

export async function retrieveCustomerStorageFile(
  storage: CustomersStorage | undefined,
  input: {
    fileId: string
    caller: CustomersStorageFileCallerAssertion
    audience?: CustomerDocumentAudience
    routeKey?: CustomerUploadRouteKey
  }
): Promise<ServiceResult<CustomersStorageFile>> {
  const callerCheck = validateCustomerFileReadCaller(input)
  if (callerCheck.error) {
    return callerCheck
  }

  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  try {
    const result = await storage.files.retrieve(input.fileId, callerCheck.data)
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}

export async function createCustomerFileReadUrl(
  storage: CustomersStorage | undefined,
  input: {
    fileId: string
    caller: CustomersStorageFileCallerAssertion
    audience?: CustomerDocumentAudience
    routeKey?: CustomerUploadRouteKey
    expiresInSeconds?: number
  }
): Promise<ServiceResult<CustomersStorageReadUrl>> {
  const callerCheck = validateCustomerFileReadCaller(input)
  if (callerCheck.error) {
    return callerCheck
  }

  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  try {
    const result = await storage.files.createReadUrl(
      input.fileId,
      callerCheck.data,
      input.expiresInSeconds !== undefined
        ? { expires_in: input.expiresInSeconds }
        : undefined
    )
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}

export async function createCustomerResourceLink(
  storage: CustomersStorage | undefined,
  params: CustomersStorageResourceLinkCreateParams,
  caller: CustomersStorageFileCallerAssertion
): Promise<ServiceResult<CustomersStorageResourceLink>> {
  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  try {
    const result = await storage.resourceLinks.create(params, caller)
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}

export async function listCustomerResourceLinks(
  storage: CustomersStorage | undefined,
  params: CustomersStorageResourceLinkListParams,
  caller: CustomersStorageFileCallerAssertion
): Promise<ServiceResult<CustomersStorageResourceLink[]>> {
  if (!storage) {
    return {
      data: null,
      error: getError('projects/customers-storage-unavailable'),
    }
  }

  try {
    const result = await storage.resourceLinks.list(params, caller)
    if (result.error) {
      return { data: null, error: mapStorageError(result.error) }
    }
    return { data: result.data.data, error: null }
  } catch (err) {
    return { data: null, error: storageUnavailableError(err) }
  }
}
