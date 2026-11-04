import { toCursorQuery } from '@876/projects/shared/core/client/index'
import {
  CustomerImportResultSchema,
  type CustomerImportResult,
  type CustomerImportRawRow,
} from '../../customer-import.js'

import {
  BillingCustomerListSchema,
  BillingCustomerCreatedSchema,
  BillingCustomerSchema,
  DeletedBillingCustomerSchema,
  customerDocumentTemplateSchema,
  customerDocumentTemplateListSchema,
  deletedCustomerDocumentTemplateSchema,
} from '../schemas.js'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
import type {
  BillingCustomer,
  BillingCustomerCreated,
  BillingCustomerCreateParams,
  BillingCustomerList,
  BillingCustomerLinkParams,
  BillingCustomerListParams,
  BillingCustomerUpdateParams,
  DeletedBillingCustomer,
  IntegrationCreateOptions,
} from '../types/index.js'

function collectionPath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/customers`
}

/** `$876.billing.customers.*` — organization-scoped customer integrations. */
export function createIntegrationCustomersResource(
  runtime: IntegrationRuntime
) {
  return {
    import(organizationId: string, input: { rows: CustomerImportRawRow[] }) {
      return IntegrationRequest<CustomerImportResult>(
        runtime,
        {
          method: 'POST',
          path: `${collectionPath(organizationId)}/import`,
          body: input,
        },
        CustomerImportResultSchema
      )
    },
    documentTemplates: {
      list(organizationId: string, customerId: string) {
        return IntegrationRequest(
          runtime,
          {
            method: 'GET',
            path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}/document-templates`,
          },
          customerDocumentTemplateListSchema
        )
      },
      update(
        organizationId: string,
        customerId: string,
        documentType: string,
        templateId: string
      ) {
        return IntegrationRequest(
          runtime,
          {
            method: 'PUT',
            path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}/document-templates/${encodeURIComponent(documentType)}`,
            body: { templateId },
          },
          customerDocumentTemplateSchema
        )
      },
      delete(organizationId: string, customerId: string, documentType: string) {
        return IntegrationRequest(
          runtime,
          {
            method: 'DELETE',
            path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}/document-templates/${encodeURIComponent(documentType)}`,
          },
          deletedCustomerDocumentTemplateSchema
        )
      },
    },
    /** Lists Billing customers for a core organization. */
    list(organizationId: string, params: BillingCustomerListParams = {}) {
      return IntegrationRequest<BillingCustomerList>(
        runtime,
        {
          method: 'GET',
          path: collectionPath(organizationId),
          query: {
            q: params.q,
            ...toCursorQuery(params),
            status: params.status,
            user_id: params.userId,
            organization_id: params.organizationId,
            ids: params.ids?.length ? params.ids.join(',') : undefined,
          },
        },
        BillingCustomerListSchema
      )
    },

    /** Retrieves one Billing customer for a core organization. */
    retrieve(organizationId: string, customerId: string) {
      return IntegrationRequest<BillingCustomer>(
        runtime,
        {
          method: 'GET',
          path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}`,
        },
        BillingCustomerSchema
      )
    },

    /** Creates a Billing customer for a core organization. */
    create(
      organizationId: string,
      params: BillingCustomerCreateParams,
      options: IntegrationCreateOptions
    ) {
      return IntegrationRequest<BillingCustomerCreated>(
        runtime,
        {
          method: 'POST',
          path: collectionPath(organizationId),
          body: params,
          headers: { 'Idempotency-Key': options.idempotencyKey },
        },
        BillingCustomerCreatedSchema
      )
    },

    /** Updates one Billing customer for a core organization. */
    update(
      organizationId: string,
      customerId: string,
      params: BillingCustomerUpdateParams
    ) {
      return IntegrationRequest<BillingCustomer>(
        runtime,
        {
          method: 'PATCH',
          path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}`,
          body: params,
        },
        BillingCustomerSchema
      )
    },

    /** Archives one Billing customer for a core organization. */
    delete(organizationId: string, customerId: string) {
      return IntegrationRequest<DeletedBillingCustomer>(
        runtime,
        {
          method: 'DELETE',
          path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}`,
        },
        DeletedBillingCustomerSchema
      )
    },

    /** Links one Billing customer to a Core identity (never hand-edited). */
    link(
      organizationId: string,
      customerId: string,
      params: BillingCustomerLinkParams
    ) {
      return IntegrationRequest<BillingCustomer>(
        runtime,
        {
          method: 'POST',
          path: `${collectionPath(organizationId)}/${encodeURIComponent(customerId)}/link`,
          body: params,
        },
        BillingCustomerSchema
      )
    },
  }
}
