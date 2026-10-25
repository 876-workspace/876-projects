import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  ExpenseAttachmentDeletedSchema,
  ExpenseAttachmentSchema,
  ExpenseDeletedSchema,
  ExpenseListSchema,
  ExpenseSchema,
  UnbilledExpenseLineListSchema,
} from '../schemas.js'
import type {
  Expense,
  ExpenseAttachment,
  ExpenseAttachmentCreateParams,
  ExpenseAttachmentDeleted,
  ExpenseCreateParams,
  ExpenseDeleted,
  ExpenseDuplicateParams,
  ExpenseList,
  ExpenseListParams,
  ExpenseUpdateParams,
  List,
  RequestOptions,
  UnbilledExpenseLine,
} from '@876/projects/shared/billing/types/index'

/** `billing.expenses.*` — tenant-scoped expense operations. */
export function createExpensesResource(runtime: Runtime) {
  return {
    /** Lists expenses in the active Billing workspace. */
    list(params: ExpenseListParams = {}, options?: RequestOptions) {
      return Request<ExpenseList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/expenses',
          query: {
            accountingStatus: params.accountingStatus,
            billingStatus: params.billingStatus,
            vendorId: params.vendorId,
            customerId: params.customerId,
            projectId: params.projectId,
            accountId: params.accountId,
            paymentAccountId: params.paymentAccountId,
            source: params.source,
            currency: params.currency,
            billable: params.billable,
            hasReceipt: params.hasReceipt,
            dateFrom: params.dateFrom,
            dateTo: params.dateTo,
            starting_after: params.startingAfter,
            ending_before: params.endingBefore,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        ExpenseListSchema
      )
    },
    /** Retrieves a single expense by ID. */
    retrieve(expenseId: string, options?: RequestOptions) {
      return Request<Expense>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/expenses/${encodeURIComponent(expenseId)}`,
          signal: options?.signal,
        },
        ExpenseSchema
      )
    },
    /** Creates a draft expense in the active Billing workspace. */
    create(params: ExpenseCreateParams, options?: RequestOptions) {
      return Request<Expense>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/expenses',
          body: params,
          signal: options?.signal,
        },
        ExpenseSchema
      )
    },
    /** Updates an expense header. Lines and attachments use their own verbs. */
    update(
      expenseId: string,
      params: ExpenseUpdateParams,
      options?: RequestOptions
    ) {
      return Request<Expense>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/expenses/${encodeURIComponent(expenseId)}`,
          body: params,
          signal: options?.signal,
        },
        ExpenseSchema
      )
    },
    /** Deletes a draft expense by ID. */
    delete(expenseId: string, options?: RequestOptions) {
      return Request<ExpenseDeleted>(
        runtime,
        {
          method: 'DELETE',
          path: `/api/v1/expenses/${encodeURIComponent(expenseId)}`,
          signal: options?.signal,
        },
        ExpenseDeletedSchema
      )
    },
    /** Duplicates an expense onto a new business date. */
    duplicate(
      expenseId: string,
      params: ExpenseDuplicateParams = {},
      options?: RequestOptions
    ) {
      return Request<Expense>(
        runtime,
        {
          method: 'POST',
          path: `/api/v1/expenses/${encodeURIComponent(expenseId)}/duplicate`,
          body: params,
          signal: options?.signal,
        },
        ExpenseSchema
      )
    },
    attachments: {
      /** Attaches a stored file to an expense. */
      create(
        expenseId: string,
        params: ExpenseAttachmentCreateParams,
        options?: RequestOptions
      ) {
        return Request<ExpenseAttachment>(
          runtime,
          {
            method: 'POST',
            path: `/api/v1/expenses/${encodeURIComponent(expenseId)}/attachments`,
            body: params,
            signal: options?.signal,
          },
          ExpenseAttachmentSchema
        )
      },
      /** Removes an attachment from an expense. */
      delete(
        expenseId: string,
        attachmentId: string,
        options?: RequestOptions
      ) {
        return Request<ExpenseAttachmentDeleted>(
          runtime,
          {
            method: 'DELETE',
            path: `/api/v1/expenses/${encodeURIComponent(expenseId)}/attachments/${encodeURIComponent(attachmentId)}`,
            signal: options?.signal,
          },
          ExpenseAttachmentDeletedSchema
        )
      },
    },
    unbilled: {
      /** Lists a customer's billable lines awaiting invoicing. */
      list(customerId: string, options?: RequestOptions) {
        return Request<List<UnbilledExpenseLine>>(
          runtime,
          {
            method: 'GET',
            path: `/api/v1/customers/${encodeURIComponent(customerId)}/unbilled-expenses`,
            signal: options?.signal,
          },
          UnbilledExpenseLineListSchema
        )
      },
    },
  }
}
