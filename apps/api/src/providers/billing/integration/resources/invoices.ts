import type {
  DocumentEmailComposition,
  DocumentEmailPrepareParams,
  DocumentEmailSendParams,
  DocumentEmailDelivery,
} from '@876/projects/shared/billing/types/document-email'
import type {
  InvoiceSendSchedule,
  InvoiceSendScheduleInput,
} from '@876/projects/shared/billing/types/invoice-send-schedule'
import { InvoiceSendScheduleSchema } from '@876/projects/shared/billing/types/invoice-send-schedule.schema'
import {
  DocumentEmailCompositionSchema,
  DocumentEmailDeliverySchema,
} from '@876/projects/shared/billing/types/document-email.schema'
import { BillingInvoiceListSchema, BillingInvoiceSchema } from '../schemas.js'
import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
import type {
  BillingInvoice,
  BillingInvoiceCreateParams,
  BillingInvoiceFinalizeParams,
  BillingInvoiceList,
  BillingInvoiceListParams,
  BillingInvoiceUpdateParams,
  BillingInvoiceVoidParams,
  BillingInvoiceWriteOffParams,
  IntegrationCreateOptions,
} from '../types/index.js'

function collectionPath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/invoices`
}

function resourcePath(organizationId: string, invoiceId: string): string {
  return `${collectionPath(organizationId)}/${encodeURIComponent(invoiceId)}`
}

function emailQuery(params: DocumentEmailPrepareParams) {
  return {
    senderId: params.senderId,
    templateId: params.templateId,
    attachPdf: params.attachPdf,
    attachStatement: params.attachStatement,
  }
}

/** `$876.billing.invoices.*` — shared finance invoice integrations. */
export function createIntegrationInvoicesResource(runtime: IntegrationRuntime) {
  return {
    scheduledSend: {
      create(
        organizationId: string,
        invoiceId: string,
        params: InvoiceSendScheduleInput,
        options?: { idempotencyKey?: string }
      ) {
        return IntegrationRequest<InvoiceSendSchedule>(
          runtime,
          {
            method: 'POST',
            path: `${resourcePath(organizationId, invoiceId)}/scheduled-send`,
            body: params,
            headers: options?.idempotencyKey
              ? { 'Idempotency-Key': options.idempotencyKey }
              : undefined,
          },
          InvoiceSendScheduleSchema
        )
      },
      retrieve(organizationId: string, invoiceId: string) {
        return IntegrationRequest<InvoiceSendSchedule>(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(organizationId, invoiceId)}/scheduled-send`,
          },
          InvoiceSendScheduleSchema
        )
      },
      delete(organizationId: string, invoiceId: string) {
        return IntegrationRequest<InvoiceSendSchedule>(
          runtime,
          {
            method: 'DELETE',
            path: `${resourcePath(organizationId, invoiceId)}/scheduled-send`,
          },
          InvoiceSendScheduleSchema
        )
      },
    },
    list(organizationId: string, params: BillingInvoiceListParams = {}) {
      return IntegrationRequest<BillingInvoiceList>(
        runtime,
        {
          method: 'GET',
          path: collectionPath(organizationId),
          query: { status: params.status },
        },
        BillingInvoiceListSchema
      )
    },

    retrieve(organizationId: string, invoiceId: string) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        { method: 'GET', path: resourcePath(organizationId, invoiceId) },
        BillingInvoiceSchema
      )
    },

    create(
      organizationId: string,
      params: BillingInvoiceCreateParams,
      options: IntegrationCreateOptions
    ) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'POST',
          path: collectionPath(organizationId),
          body: params,
          headers: { 'Idempotency-Key': options.idempotencyKey },
        },
        BillingInvoiceSchema
      )
    },

    update(
      organizationId: string,
      invoiceId: string,
      params: BillingInvoiceUpdateParams
    ) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(organizationId, invoiceId),
          body: params,
        },
        BillingInvoiceSchema
      )
    },

    finalize(
      organizationId: string,
      invoiceId: string,
      params: BillingInvoiceFinalizeParams = {}
    ) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, invoiceId)}/finalize`,
          body: params,
        },
        BillingInvoiceSchema
      )
    },

    send(organizationId: string, invoiceId: string) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, invoiceId)}/send`,
          body: {},
        },
        BillingInvoiceSchema
      )
    },

    prepareEmail(
      organizationId: string,
      invoiceId: string,
      params: DocumentEmailPrepareParams = {}
    ) {
      return IntegrationRequest<DocumentEmailComposition>(
        runtime,
        {
          method: 'GET',
          path: `${resourcePath(organizationId, invoiceId)}/email`,
          query: emailQuery(params),
        },
        DocumentEmailCompositionSchema
      )
    },

    sendEmail(
      organizationId: string,
      invoiceId: string,
      params: DocumentEmailSendParams,
      options: IntegrationCreateOptions
    ) {
      return IntegrationRequest<DocumentEmailDelivery>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, invoiceId)}/send-email`,
          body: params,
          headers: { 'Idempotency-Key': options.idempotencyKey },
        },
        DocumentEmailDeliverySchema
      )
    },

    void(
      organizationId: string,
      invoiceId: string,
      params: BillingInvoiceVoidParams = {}
    ) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, invoiceId)}/void`,
          body: params,
        },
        BillingInvoiceSchema
      )
    },

    writeOff(
      organizationId: string,
      invoiceId: string,
      params: BillingInvoiceWriteOffParams
    ) {
      return IntegrationRequest<BillingInvoice>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(organizationId, invoiceId)}/write-off`,
          body: params,
        },
        BillingInvoiceSchema
      )
    },
  }
}
