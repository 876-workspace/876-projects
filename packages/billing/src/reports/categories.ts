/** Ordered finance report categories for the Reports Center. */
export type FinanceReportCategory = {
  /** Stable kebab-case key matching `ReportDefinition.category`. */
  key: string
  /** Human label rendered as the category heading. */
  label: string
}

/**
 * Category order and labels for Invoice and Books. Hosts render the center
 * chrome from this list rather than restating it, so a future finance report
 * appears under the right heading in both apps at once.
 */
export const FINANCE_REPORT_CATEGORIES: readonly FinanceReportCategory[] = [
  { key: 'sales', label: 'Sales' },
  { key: 'receivables', label: 'Receivables' },
  { key: 'payments', label: 'Payments' },
  { key: 'expenses', label: 'Expenses' },
]
