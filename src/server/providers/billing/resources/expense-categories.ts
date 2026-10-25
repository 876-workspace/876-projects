import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import { ExpenseCategoryListSchema, ExpenseCategorySchema } from '@876/projects/shared/billing/types/expense-category.schema'
import type {
  ExpenseCategory,
  ExpenseCategoryCreateParams,
  ExpenseCategoryList,
  ExpenseCategoryListParams,
  ExpenseCategoryUpdateParams,
  RequestOptions,
} from '@876/projects/shared/billing/types/index'

/** `billing.expenseCategories.*` — tenant-scoped expense-category operations. */
export function createExpenseCategoriesResource(runtime: Runtime) {
  return {
    list(params: ExpenseCategoryListParams = {}, options?: RequestOptions) {
      return Request<ExpenseCategoryList>(
        runtime,
        {
          method: 'GET',
          path: '/api/v1/expense-categories',
          query: {
            status: params.status,
            q: params.q,
            starting_after: params.startingAfter,
            ending_before: params.endingBefore,
            limit: params.limit,
          },
          signal: options?.signal,
        },
        ExpenseCategoryListSchema
      )
    },
    retrieve(categoryId: string, options?: RequestOptions) {
      return Request<ExpenseCategory>(
        runtime,
        {
          method: 'GET',
          path: `/api/v1/expense-categories/${encodeURIComponent(categoryId)}`,
          signal: options?.signal,
        },
        ExpenseCategorySchema
      )
    },
    create(params: ExpenseCategoryCreateParams, options?: RequestOptions) {
      return Request<ExpenseCategory>(
        runtime,
        {
          method: 'POST',
          path: '/api/v1/expense-categories',
          body: params,
          signal: options?.signal,
        },
        ExpenseCategorySchema
      )
    },
    update(categoryId: string, params: ExpenseCategoryUpdateParams, options?: RequestOptions) {
      return Request<ExpenseCategory>(
        runtime,
        {
          method: 'PATCH',
          path: `/api/v1/expense-categories/${encodeURIComponent(categoryId)}`,
          body: params,
          signal: options?.signal,
        },
        ExpenseCategorySchema
      )
    },
    activate(categoryId: string, options?: RequestOptions) {
      return Request<ExpenseCategory>(
        runtime,
        {
          method: 'POST',
          path: `/api/v1/expense-categories/${encodeURIComponent(categoryId)}/activate`,
          signal: options?.signal,
        },
        ExpenseCategorySchema
      )
    },
    deactivate(categoryId: string, options?: RequestOptions) {
      return Request<ExpenseCategory>(
        runtime,
        {
          method: 'POST',
          path: `/api/v1/expense-categories/${encodeURIComponent(categoryId)}/deactivate`,
          signal: options?.signal,
        },
        ExpenseCategorySchema
      )
    },
  }
}
