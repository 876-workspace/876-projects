import type {
  DocumentEmailComposition,
  DocumentEmailPrepareParams,
  DocumentEmailSendOptions,
  DocumentEmailSendParams,
  DocumentEmailDelivery,
} from '@876/projects/shared/billing/types/document-email'
import type {
  InvoiceSendSchedule,
  InvoiceSendScheduleInput,
  InvoiceSendScheduleOptions,
} from '@876/projects/shared/billing/types/invoice-send-schedule'
import { InvoiceSendScheduleSchema } from '@876/projects/shared/billing/types/invoice-send-schedule.schema'
import {
  DocumentEmailCompositionSchema,
  DocumentEmailDeliverySchema,
} from '@876/projects/shared/billing/types/document-email.schema'
import { InvoiceDetailSchema } from '@876/projects/shared/billing/types/invoice.schema'
import type { InvoiceDetail } from '@876/projects/shared/billing/types/invoice'

import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  DeletedInvoiceSchema,
  InvoiceCreatedSchema,
  InvoiceListSchema,
  InvoiceSchema,
  RecurringInvoiceSchema,
} from '../schemas.js'
import type {
  Invoice,
  InvoiceCreated,
  InvoiceCreateParams,
  InvoiceFinalizeParams,
  InvoiceList,
  InvoiceListParams,
  InvoiceVoidParams,
  InvoiceWriteOffParams,
  InvoiceUpdateParams,
  DeletedInvoice,
  RecurringInvoice,
  RecurringInvoiceFromInvoiceParams,
  RequestOptions,
} from '@876/projects/shared/billing/types/index'

function resourcePath(invoiceId: string) {
  return `/api/v1/invoices/${encodeURIComponent(invoiceId)}`
}

function emailQuery(params: DocumentEmailPrepareParams) {
  return {
    senderId: params.senderId,
    templateId: params.templateId,
    attachPdf: params.attachPdf,
    attachStatement: params.attachStatement,
  }
}

/** `$876.billing.invoices.*` — tenant-scoped invoice operations. */
export function createInvoicesResource(runtime: Runtime) {
  return {
    scheduledSend: {
      create(
        invoiceId: string,
        params: InvoiceSendScheduleInput,
        options?: InvoiceSendScheduleOptions
      ) {
        return Request<InvoiceSendSchedule>(
          runtime,
          {
            method: 'POST',
            path: `${resourcePath(invoiceId)}/scheduled-send`,
            body: params,
            headers: options?.idempotencyKey
              ? { 'Idempotency-Key': options.idempotencyKey }
              : undefined,
            signal: options?.signal,
          },
          InvoiceSendScheduleSchema
        )
      },
      retrieve(invoiceId: string, options?: RequestOptions) {
        return Request<InvoiceSendSchedule>(
          runtime,
          {
            method: 'GET',
            path: `${resourcePath(invoiceId)}/scheduled-send`,
            signal: options?.signal,
          },
          InvoiceSendScheduleSchema
        )
      },
      delete(invoiceId: string, options?: RequestOptions) {
        return Request<InvoiceSendSchedule>(
          runtime,
          {
            method: 'DELETE',
            path: `${resourcePath(invoiceId)}/scheduled-send`,
            signal: options?.signal,
          },
          InvoiceSendScheduleSchema
        )
      },
    },
    /** Lists invoices in the active Billing workspace. */
    list(params: InvoiceListParams = {}, options?: RequestOptions) {
      return Request<InvoiceList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/invoices',
          query: params as Record<
            string,
            string | number | boolean | undefined
          >,
          signal: options?.signal,
        },
        InvoiceListSchema
      )
    },
    /** Creates a draft invoice in the active Billing workspace. */
    create(params: InvoiceCreateParams, options?: RequestOptions) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/invoices',
          body: params,
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Retrieves a single invoice by ID. */
    retrieve(invoiceId: string, options?: RequestOptions) {
      return Request<InvoiceDetail>(
        runtime,
        {
          method: 'GET',
          path: resourcePath(invoiceId),
          signal: options?.signal,
        },
        InvoiceDetailSchema
      )
    },
    /** Updates a draft invoice. */
    update(
      invoiceId: string,
      params: InvoiceUpdateParams,
      options?: RequestOptions
    ) {
      return Request<Invoice>(
        runtime,
        {
          method: 'PATCH',
          path: resourcePath(invoiceId),
          body: params,
          signal: options?.signal,
        },
        InvoiceSchema
      )
    },
    /** Deletes a draft invoice. */
    delete(invoiceId: string, options?: RequestOptions) {
      return Request<DeletedInvoice>(
        runtime,
        {
          method: 'DELETE',
          path: resourcePath(invoiceId),
          signal: options?.signal,
        },
        DeletedInvoiceSchema
      )
    },
    /** Finalizes a draft invoice and posts its receivable. */
    finalize(
      invoiceId: string,
      params: InvoiceFinalizeParams = {},
      options?: RequestOptions
    ) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/finalize`,
          body: params,
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Records that a finalized invoice was sent without replacing its financial state. */
    send(invoiceId: string, options?: RequestOptions) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/send`,
          body: {},
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Resolves the default recipient, sender, and rendered template without sending. */
    prepareEmail(
      invoiceId: string,
      params: DocumentEmailPrepareParams = {},
      options?: RequestOptions
    ) {
      return Request<DocumentEmailComposition>(
        runtime,
        {
          method: 'GET',
          path: `${resourcePath(invoiceId)}/email`,
          query: emailQuery(params),
          signal: options?.signal,
        },
        DocumentEmailCompositionSchema
      )
    },
    /** Sends an invoice email through the shared Communications service. */
    sendEmail(
      invoiceId: string,
      params: DocumentEmailSendParams,
      options: DocumentEmailSendOptions
    ) {
      return Request<DocumentEmailDelivery>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/send-email`,
          body: params,
          headers: { 'Idempotency-Key': options.idempotencyKey },
          signal: options.signal,
        },
        DocumentEmailDeliverySchema
      )
    },
    /** Voids an unsettled finalized invoice. */
    void(
      invoiceId: string,
      params: InvoiceVoidParams = {},
      options?: RequestOptions
    ) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/void`,
          body: params,
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Writes off the invoice's full remaining receivable. */
    writeOff(
      invoiceId: string,
      params: InvoiceWriteOffParams,
      options?: RequestOptions
    ) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/write-off`,
          body: params,
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Clones an invoice as a new draft. */
    clone(invoiceId: string, options?: RequestOptions) {
      return Request<InvoiceCreated>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/clone`,
          body: {},
          signal: options?.signal,
        },
        InvoiceCreatedSchema
      )
    },
    /** Creates a recurring profile from the invoice snapshot. */
    makeRecurring(
      invoiceId: string,
      params: RecurringInvoiceFromInvoiceParams,
      options?: RequestOptions
    ) {
      return Request<RecurringInvoice>(
        runtime,
        {
          method: 'POST',
          path: `${resourcePath(invoiceId)}/make-recurring`,
          body: params,
          signal: options?.signal,
        },
        RecurringInvoiceSchema
      )
    },
  }
}
