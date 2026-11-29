import { getError } from './kernel/errors.js';
import type { ServiceResult } from './kernel/result.js';

export interface CustomersCrmError {
  code: string;
  message: string;
  status?: number | undefined;
  detail?: unknown;
}

export type CustomersCrmResult<T> =
  | { data: T; error: null }
  | { data: null; error: CustomersCrmError };

export interface CustomersCrmRequest {
  object?: 'request';
  id: string;
  tenantId: string;
  customerId: string;
  number?: string | number | undefined;
  subject: string;
  categoryId?: string | null | undefined;
  subcategoryId?: string | null | undefined;
  status: string;
  priorityId?: string | null | undefined;
  channel: string;
  teamId?: string | null | undefined;
  assigneeId?: string | null | undefined;
  ownerId?: string | null | undefined;
  requesterUserId: string | null;
  requesterContactId: string | null;
  createdBy?: string | null | undefined;
  relatedResourceType?: string | null | undefined;
  relatedResourceId?: string | null | undefined;
  sourceApp?: string | null | undefined;
  resolvedAt?: string | number | null | undefined;
  closedAt?: string | number | null | undefined;
  createdAt?: string | number | undefined;
  updatedAt?: string | number | undefined;
}

export interface CustomersCrmNote {
  object?: 'request_note';
  id: string;
  tenantId: string;
  requestId: string;
  body: string;
  authorId: string;
  internal: boolean;
  visibility: string;
  kind: string;
  emailMessageId?: string | null | undefined;
  emailDirection?: string | null | undefined;
  emailFrom?: string | null | undefined;
  emailTo?: string[] | null | undefined;
  emailCc?: string[] | null | undefined;
  emailSubject?: string | null | undefined;
  editedAt?: string | number | null | undefined;
  createdAt?: string | number | undefined;
  updatedAt?: string | number | undefined;
}

export interface CustomersCrmNoteList {
  object: 'list';
  data: CustomersCrmNote[];
  has_more: boolean;
  total_count: number | null;
  url: string;
}

export interface CustomersCrmCustomer {
  object?: 'customer_profile';
  profile: {
    id: string;
    tenantId: string;
    billingCustomerId: string;
    ownerId?: string | null | undefined;
    status?: string | undefined;
  };
  customer?: {
    id: string;
    name?: string | null | undefined;
    email?: string | null | undefined;
  } | null | undefined;
}

export interface CustomersCrmRequestRetrieveOptions {
  signal?: AbortSignal;
}

export interface CustomersCrmRequestNoteListOptions {
  viewerId?: string;
  includePrivate?: boolean;
  signal?: AbortSignal;
}

/**
 * Narrow structural interface over `@876/crm/service` (`CrmServiceClient`).
 * CRM is optional per D16: when omitted or unreachable, Projects direct
 * requests, reads, updates, and dispositions remain operational.
 */
export interface CustomersCrm {
  requests: {
    retrieve(
      organizationId: string,
      id: string,
      options?: CustomersCrmRequestRetrieveOptions,
    ): Promise<CustomersCrmResult<CustomersCrmRequest>>;
  };
  requestNotes: {
    list(
      organizationId: string,
      requestId: string,
      options?: CustomersCrmRequestNoteListOptions,
    ): Promise<CustomersCrmResult<CustomersCrmNoteList>>;
  };
  customers?: {
    retrieve(
      organizationId: string,
      id: string,
      options?: CustomersCrmRequestRetrieveOptions,
    ): Promise<CustomersCrmResult<CustomersCrmCustomer>>;
  };
}

export function isCrmRequestNotFoundError(error: CustomersCrmError): boolean {
  return error.code === 'crm/request-not-found' || error.status === 404;
}

export function isCrmCustomerNotFoundError(error: CustomersCrmError): boolean {
  return error.code === 'crm/customer-not-found' || error.status === 404;
}

export async function retrieveCrmRequest(
  crm: CustomersCrm | undefined,
  organizationId: string,
  crmRequestId: string,
): Promise<ServiceResult<CustomersCrmRequest>> {
  if (!crm) {
    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: 'CRM integration is not configured for this environment.',
      }),
    };
  }

  let result: CustomersCrmResult<CustomersCrmRequest>;
  try {
    result = await crm.requests.retrieve(organizationId, crmRequestId);
  } catch {
    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: 'Unable to reach CRM service while retrieving request.',
      }),
    };
  }

  if (result.error !== null) {
    if (isCrmRequestNotFoundError(result.error)) {
      return {
        data: null,
        error: getError('projects/customers-crm-request-not-found', {
          param: 'crmRequestId',
        }),
      };
    }

    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: result.error.message || 'Unable to retrieve CRM request.',
      }),
    };
  }

  return { data: result.data, error: null };
}

export async function listCrmRequestNotes(
  crm: CustomersCrm | undefined,
  organizationId: string,
  crmRequestId: string,
  options?: CustomersCrmRequestNoteListOptions,
): Promise<ServiceResult<CustomersCrmNote[]>> {
  if (!crm) {
    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: 'CRM integration is not configured for this environment.',
      }),
    };
  }

  let result: CustomersCrmResult<CustomersCrmNoteList>;
  try {
    result = await crm.requestNotes.list(organizationId, crmRequestId, options);
  } catch {
    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: 'Unable to reach CRM service while listing request notes.',
      }),
    };
  }

  if (result.error !== null) {
    if (isCrmRequestNotFoundError(result.error)) {
      return {
        data: null,
        error: getError('projects/customers-crm-request-not-found', {
          param: 'crmRequestId',
        }),
      };
    }

    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: result.error.message || 'Unable to list CRM request notes.',
      }),
    };
  }

  return { data: result.data.data, error: null };
}

/**
 * Resolves Billing `cus_*` from a retrieved CRM request. In `@876/crm`,
 * `request.customerId` identifies a CRM CustomerProfile (`crm_cus_*`), whose
 * `profile.billingCustomerId` links to `@876/billing`. When no CRM customers
 * client is wired (e.g. a simplified caller or test double), callers pass a
 * Billing ID in `customerId` or provide `billingCustomerId` explicitly.
 */
export async function resolveCrmBillingCustomerId(
  crm: CustomersCrm | undefined,
  organizationId: string,
  crmRequest: CustomersCrmRequest,
): Promise<ServiceResult<string>> {
  if (!crm || !crm.customers) {
    return { data: crmRequest.customerId, error: null };
  }

  let result: CustomersCrmResult<CustomersCrmCustomer>;
  try {
    result = await crm.customers.retrieve(organizationId, crmRequest.customerId);
  } catch {
    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: 'Unable to reach CRM service while resolving customer.',
      }),
    };
  }

  if (result.error !== null) {
    if (isCrmCustomerNotFoundError(result.error)) {
      return {
        data: null,
        error: getError('projects/customers-billing-customer-not-found', {
          param: 'billingCustomerId',
          description: 'CRM customer profile could not be resolved to a billing customer.',
        }),
      };
    }

    return {
      data: null,
      error: getError('projects/customers-crm-unavailable', {
        description: result.error.message || 'Unable to resolve CRM customer.',
      }),
    };
  }

  return { data: result.data.profile.billingCustomerId, error: null };
}
