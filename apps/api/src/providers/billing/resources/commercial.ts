import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  PaymentTermCreatedSchema,
  PaymentTermListSchema,
  SalespersonCreatedSchema,
  SalespersonListSchema,
} from '../schemas.js'
import {
  PaymentTermDeletedSchema,
  PaymentTermSchema,
  type List,
  type PaymentTerm,
  type PaymentTermCreateParams,
  type PaymentTermDeleted,
  type PaymentTermListParams,
  type PaymentTermUpdateParams,
  type RequestOptions,
  type Salesperson,
  type SalespersonCreateParams,
} from '@876/projects/shared/billing/types/index'

function paymentTermPath(paymentTermId: string) {
  return `/api/v1/payment-terms/${encodeURIComponent(paymentTermId)}`
}

/** `billing.paymentTerms.*` - organization-wide rules that derive due dates. */
export function createPaymentTermsResource(runtime: Runtime) {
  return {
    list(params?: PaymentTermListParams, options?: RequestOptions) {
      return Request<List<PaymentTerm>>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/payment-terms',
          query: params?.status ? { status: params.status } : undefined,
          signal: options?.signal,
        },
        PaymentTermListSchema
      )
    },
    create(params: PaymentTermCreateParams, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/payment-terms',
          body: params,
          signal: options?.signal,
        },
        PaymentTermCreatedSchema
      )
    },
    update(
      paymentTermId: string,
      params: PaymentTermUpdateParams,
      options?: RequestOptions
    ) {
      return Request<PaymentTerm>(
        runtime,
        {
          method: 'PATCH',
          path: paymentTermPath(paymentTermId),
          body: params,
          signal: options?.signal,
        },
        PaymentTermSchema
      )
    },
    delete(paymentTermId: string, options?: RequestOptions) {
      return Request<PaymentTermDeleted>(
        runtime,
        {
          method: 'DELETE',
          path: paymentTermPath(paymentTermId),
          signal: options?.signal,
        },
        PaymentTermDeletedSchema
      )
    },
    setDefault(paymentTermId: string, options?: RequestOptions) {
      return Request<PaymentTerm>(
        runtime,
        {
          method: 'POST',
          path: `${paymentTermPath(paymentTermId)}/set-default`,
          body: {},
          signal: options?.signal,
        },
        PaymentTermSchema
      )
    },
  }
}

export function createSalespeopleResource(runtime: Runtime) {
  return {
    list(options?: RequestOptions) {
      return Request<List<Salesperson>>(
        runtime,
        { method: 'GET', path: '/api/v1/salespeople', signal: options?.signal },
        SalespersonListSchema
      )
    },
    create(params: SalespersonCreateParams, options?: RequestOptions) {
      return Request(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/salespeople',
          body: params,
          signal: options?.signal,
        },
        SalespersonCreatedSchema
      )
    },
  }
}
