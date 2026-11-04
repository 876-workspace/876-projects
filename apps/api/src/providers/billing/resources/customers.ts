import {
  CustomerImportResultSchema,
  type CustomerImportRawRow,
  type CustomerImportResult,
} from '../customer-import.js'
import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { z } from 'zod'
import {
  CustomerAccountSchema,
  CustomerCreatedSchema,
  CustomerContactCreatedSchema,
  CustomerContactListSchema,
  CustomerContactSchema,
  CustomerListSchema,
  CustomerSchema,
  DeletedCustomerSchema,
  DeletedCustomerContactSchema,
  InvoiceCreatedSchema,
  customerDocumentTemplateSchema,
  customerDocumentTemplateListSchema,
  deletedCustomerDocumentTemplateSchema,
} from '../schemas.js'
import type { CustomerAccountProjection } from '@876/projects/shared/billing/types/customer-account'
import type {
  Customer,
  CustomerCreated,
  CustomerContact,
  CustomerContactCreateParams,
  CustomerContactCreated,
  CustomerContactList,
  CustomerContactUpdateParams,
  CustomerCreateParams,
  CustomerList,
  CustomerListParams,
  CustomerOpeningBalanceParams,
  CustomerUpdateParams,
  DeletedCustomer,
  DeletedCustomerContact,
  InvoiceCreated,
  RequestOptions,
} from '@876/projects/shared/billing/types/index'

/** `$876.billing.customers.*` — tenant-scoped customer operations. */
const resourceSchema = z.object({
  type: z.string(),
  id: z.string(),
  number: z.string().nullable(),
})
const timelineListSchema = <T extends z.ZodType>(item: T) =>
  z.object({
    object: z.literal('list'),
    data: z.array(item),
    has_more: z.boolean(),
    total_count: z.number().nullable(),
    url: z.string(),
  })
const activityListSchema = timelineListSchema(
  z.object({
    object: z.literal('customer-activity'),
    id: z.string(),
    type: z.string(),
    occurredAt: z.number(),
    resource: resourceSchema,
  })
)
const mailListSchema = timelineListSchema(
  z.object({
    object: z.literal('customer-mail'),
    id: z.string(),
    subject: z.string(),
    recipients: z.array(
      z.object({ email: z.string(), name: z.string().optional() })
    ),
    status: z.string(),
    sentAt: z.number().nullable(),
    resource: resourceSchema,
  })
)

export function createCustomersResource(runtime: Runtime) {
  return {
    activity: {
      list(
        customerId: string,
        query: { starting_after?: string; limit?: number } = {}
      ) {
        const search = new URLSearchParams()
        if (query.starting_after)
          search.set('starting_after', query.starting_after)
        if (query.limit) search.set('limit', String(query.limit))
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/activity${search.size ? `?${search}` : ''}`,
          },
          activityListSchema
        )
      },
    },
    mails: {
      list(
        customerId: string,
        query: { starting_after?: string; limit?: number } = {}
      ) {
        const search = new URLSearchParams()
        if (query.starting_after)
          search.set('starting_after', query.starting_after)
        if (query.limit) search.set('limit', String(query.limit))
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/mails${search.size ? `?${search}` : ''}`,
          },
          mailListSchema
        )
      },
    },
    documentTemplates: {
      list(customerId: string, options?: RequestOptions) {
        return Request(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/document-templates`,
            signal: options?.signal,
          },
          customerDocumentTemplateListSchema
        )
      },
      update(
        customerId: string,
        documentType: string,
        templateId: string,
        options?: RequestOptions
      ) {
        return Request(
          runtime,
          {
            method: 'PUT',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/document-templates/${encodeURIComponent(documentType)}`,
            body: { templateId },
            signal: options?.signal,
          },
          customerDocumentTemplateSchema
        )
      },
      delete(
        customerId: string,
        documentType: string,
        options?: RequestOptions
      ) {
        return Request(
          runtime,
          {
            method: 'DELETE',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/document-templates/${encodeURIComponent(documentType)}`,
            signal: options?.signal,
          },
          deletedCustomerDocumentTemplateSchema
        )
      },
    },
    contacts: {
      list(customerId: string, options?: RequestOptions) {
        return Request<CustomerContactList>(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/contacts`,
            signal: options?.signal,
          },
          CustomerContactListSchema
        )
      },
      retrieve(
        customerId: string,
        contactId: string,
        options?: RequestOptions
      ) {
        return Request<CustomerContact>(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/contacts/${encodeURIComponent(contactId)}`,
            signal: options?.signal,
          },
          CustomerContactSchema
        )
      },
      create(
        customerId: string,
        params: CustomerContactCreateParams,
        options?: RequestOptions
      ) {
        return Request<CustomerContactCreated>(
          runtime,
          {
            method: 'POST',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/contacts`,
            body: params,
            signal: options?.signal,
          },
          CustomerContactCreatedSchema
        )
      },
      update(
        customerId: string,
        contactId: string,
        params: CustomerContactUpdateParams,
        options?: RequestOptions
      ) {
        return Request<CustomerContact>(
          runtime,
          {
            method: 'PATCH',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/contacts/${encodeURIComponent(contactId)}`,
            body: params,
            signal: options?.signal,
          },
          CustomerContactSchema
        )
      },
      delete(customerId: string, contactId: string, options?: RequestOptions) {
        return Request<DeletedCustomerContact>(
          runtime,
          {
            method: 'DELETE',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/contacts/${encodeURIComponent(contactId)}`,
            signal: options?.signal,
          },
          DeletedCustomerContactSchema
        )
      },
    },
    /** Imports external customers into the active Billing workspace. */
    import(rows: CustomerImportRawRow[], options?: RequestOptions) {
      return Request<CustomerImportResult>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/customers/import',
          body: { rows },
          signal: options?.signal,
        },
        CustomerImportResultSchema
      )
    },
    /** Creates a customer in the active Billing workspace. */
    create(params: CustomerCreateParams, options?: RequestOptions) {
      return Request<CustomerCreated>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/customers',
          body: params,
          signal: options?.signal,
        },
        CustomerCreatedSchema
      )
    },
    /** Retrieves customer balances and the latest statement entries. */
    account(customerId: string, options?: RequestOptions) {
      return Request<CustomerAccountProjection>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}/account`,
          signal: options?.signal,
        },
        CustomerAccountSchema
      )
    },
    /** Records a receivable brought forward from another system. */
    recordOpeningBalance(
      customerId: string,
      params: CustomerOpeningBalanceParams,
      options?: RequestOptions
    ) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}/opening-balance`,
          body: params,
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Lists customers in the active Billing workspace. */
    list(params: CustomerListParams = {}, options?: RequestOptions) {
      return Request<CustomerList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/customers',
          query: {
            status: params.status,
            q: params.q,
            ids: params.ids?.join(','),
            userId: params.userId,
            organizationId: params.organizationId,
            starting_after: params.starting_after,
            ending_before: params.ending_before,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        CustomerListSchema
      )
    },
    /** Retrieves a single customer by ID. */
    retrieve(customerId: string, options?: RequestOptions) {
      return Request<Customer>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}`,
          signal: options?.signal,
        },
        CustomerSchema
      )
    },
    /** Updates an existing customer. */
    update(
      customerId: string,
      params: CustomerUpdateParams,
      options?: RequestOptions
    ) {
      return Request<Customer>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}`,
          body: params,
          signal: options?.signal,
        },
        CustomerSchema
      )
    },
    /** Deletes a customer by ID. */
    delete(customerId: string, options?: RequestOptions) {
      return Request<DeletedCustomer>(
        runtime,
        {
          method: 'DELETE',
          path: `/api/v1/customers/${encodeURIComponent(customerId)}`,
          signal: options?.signal,
        },
        DeletedCustomerSchema
      )
    },
  }
}
