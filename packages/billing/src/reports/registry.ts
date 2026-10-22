import { createReportRegistry } from '@876/reports/registry'

import { expensesReportDefinitions } from './expenses'
import { paymentsReportDefinitions } from './payments'
import { receivablesReportDefinitions } from './receivables'
import { salesReportDefinitions } from './sales'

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
} from './sales'

export {
  arAgingSummaryReport,
  arAgingDetailsReport,
  customerBalanceSummaryReport,
  invoiceDetailsReport,
  quoteDetailsReport,
  receivablesReportDefinitions,
} from './receivables'

export {
  paymentsReceivedReport,
  refundHistoryReport,
  creditNoteDetailsReport,
  timeToGetPaidReport,
  paymentsReportDefinitions,
} from './payments'

export {
  expenseDetailsReport,
  expensesByCategoryReport,
  expensesReportDefinitions,
} from './expenses'

export { FINANCE_REPORT_CATEGORIES } from './categories'
export type { FinanceReportCategory } from './categories'

