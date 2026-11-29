import type { RequestOptions, Result } from '../../types.js'
import {
  createListEnvelopeSchema,
  customerDetailSchema,
  customerProjectLinkSchema,
  customerProjectUnlinkSchema,
  customersBootstrapSchema,
  customersModuleRoot,
  customerSummarySchema,
  type CustomerDetailDto,
  type CustomerProjectLinkDto,
  type CustomerProjectRole,
  type CustomerProjectUnlinkResult,
  type CustomersBootstrapResult,
  type CustomersListEnvelope,
  type CustomerSummaryDto,
} from './customers-schemas.js'
import { request } from '../../request.js'
import type { Runtime as ProjectsRuntime } from '../../runtime.js'

export type ListCustomersInput = {
  q?: string
  status?: 'ACTIVE' | 'ARCHIVED'
  limit?: number
  startingAfter?: string
  endingBefore?: string
}

export type ListCustomerLinksInput = {
  projectId?: string
  billingCustomerId?: string
  role?: CustomerProjectRole
  isPrimary?: boolean
  limit?: number
  offset?: number
}

export type LinkProjectCustomerInput = {
  billingCustomerId: string
  role?: CustomerProjectRole
  isPrimary?: boolean
}

export type UpdateProjectCustomerLinkInput = {
  role?: CustomerProjectRole
  isPrimary?: boolean
}

const customerSummaryListSchema = createListEnvelopeSchema(customerSummarySchema)
const customerProjectLinkListSchema = createListEnvelopeSchema(
  customerProjectLinkSchema
)

function customerPath(organizationId: string, customerId: string) {
  return `${customersModuleRoot(organizationId)}/customers/${encodeURIComponent(customerId)}`
}

function projectCustomersPath(organizationId: string, projectId: string) {
  return `${customersModuleRoot(organizationId)}/projects/${encodeURIComponent(projectId)}/customers`
}

function projectCustomerLinkPath(
  organizationId: string,
  projectId: string,
  linkId: string
) {
  return `${projectCustomersPath(organizationId, projectId)}/${encodeURIComponent(linkId)}`
}

/**
 * SDK client resource for the `customers` Cloud module: customer reads,
 * tenant bootstrap (`requirement` work-item type seed), and customer-project links.
 */
export function createCustomersResource(runtime: ProjectsRuntime) {
  return {
    bootstrap(
      organizationId: string,
      options: RequestOptions = {}
    ): Promise<Result<CustomersBootstrapResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${customersModuleRoot(organizationId)}/bootstrap`,
          signal: options.signal,
        },
        customersBootstrapSchema
      )
    },

    list(
      organizationId: string,
      query?: ListCustomersInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<CustomerSummaryDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/customers`,
          query,
          signal: options.signal,
        },
        customerSummaryListSchema
      )
    },

    get(
      organizationId: string,
      customerId: string,
      options: RequestOptions = {}
    ): Promise<Result<CustomerDetailDto>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: customerPath(organizationId, customerId),
          signal: options.signal,
        },
        customerDetailSchema
      )
    },

    listLinks(
      organizationId: string,
      query?: ListCustomerLinksInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<CustomerProjectLinkDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${customersModuleRoot(organizationId)}/customer-links`,
          query,
          signal: options.signal,
        },
        customerProjectLinkListSchema
      )
    },

    listProjectCustomers(
      organizationId: string,
      projectId: string,
      options: RequestOptions = {}
    ): Promise<Result<CustomersListEnvelope<CustomerProjectLinkDto>>> {
      return request(
        runtime,
        {
          method: 'GET',
          path: projectCustomersPath(organizationId, projectId),
          signal: options.signal,
        },
        customerProjectLinkListSchema
      )
    },

    linkProject(
      organizationId: string,
      projectId: string,
      input: LinkProjectCustomerInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomerProjectLinkDto>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: projectCustomersPath(organizationId, projectId),
          body: input,
          signal: options.signal,
        },
        customerProjectLinkSchema
      )
    },

    updateProjectLink(
      organizationId: string,
      projectId: string,
      linkId: string,
      input: UpdateProjectCustomerLinkInput,
      options: RequestOptions = {}
    ): Promise<Result<CustomerProjectLinkDto>> {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: projectCustomerLinkPath(organizationId, projectId, linkId),
          body: input,
          signal: options.signal,
        },
        customerProjectLinkSchema
      )
    },

    unlinkProject(
      organizationId: string,
      projectId: string,
      linkId: string,
      options: RequestOptions = {}
    ): Promise<Result<CustomerProjectUnlinkResult>> {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: projectCustomerLinkPath(organizationId, projectId, linkId),
          signal: options.signal,
        },
        customerProjectUnlinkSchema
      )
    },
  }
}
