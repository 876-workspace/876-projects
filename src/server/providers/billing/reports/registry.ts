import { createReportRegistry } from '@876/projects/shared/reports/registry'

import { expensesReportDefinitions } from './expenses.js'
import { paymentsReportDefinitions } from './payments.js'
import { receivablesReportDefinitions } from './receivables.js'
import { salesReportDefinitions } from './sales.js'

const allFinanceDefinitions = [
  ...salesReportDefinitions,
  ...receivablesReportDefinitions,
  ...paymentsReportDefinitions,
  ...expensesReportDefinitions,
] as const

export const financeReportRegistry = createReportRegistry(
  'billing',
  allFinanceDefinitions
)

export type FinanceReportKey = (typeof allFinanceDefinitions)[number]['key']

export {
  salesByCustomerReport,
  salesByItemReport,
  salesBySalespersonReport,
  salesReportDefinitions,
} from './sales.js'

export {
  arAgingSummaryReport,
  arAgingDetailsReport,
  customerBalanceSummaryReport,
  invoiceDetailsReport,
  quoteDetailsReport,
  receivablesReportDefinitions,
} from './receivables.js'

export {
  paymentsReceivedReport,
  refundHistoryReport,
  creditNoteDetailsReport,
  timeToGetPaidReport,
  paymentsReportDefinitions,
} from './payments.js'

export {
  expenseDetailsReport,
  expensesByCategoryReport,
  expensesReportDefinitions,
} from './expenses.js'

export { FINANCE_REPORT_CATEGORIES } from './categories.js'
export type { FinanceReportCategory } from './categories.js'
