import type { List } from './common.js'

export type ExpenseCategoryStatus = 'active' | 'inactive'

export type ExpenseCategory = {
  object: 'expense-category'
  id: string
  name: string
  description: string | null
  status: ExpenseCategoryStatus
}

export type ExpenseCategoryList = List<ExpenseCategory>

export type ExpenseCategoryListParams = {
  status?: 'active' | 'inactive' | 'all'
  q?: string
  startingAfter?: string
  endingBefore?: string
  limit?: number
}

export type ExpenseCategoryCreateParams = {
  name: string
  description?: string | null
}

export type ExpenseCategoryUpdateParams = {
  name?: string
  description?: string | null
}
