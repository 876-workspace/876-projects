import { defineReport } from '@876/projects/shared/reports/definition'

const capabilities = {
  pin: true,
  customize: true,
  save: true,
  export: true,
  print: true,
  compare: false,
  group: false,
  chart: true,
} as const

// ─── Expense Details ──────────────────────────────────────────────────────────

export const expenseDetailsReport = defineReport({
  key: 'expense-details',
  version: 1,
  name: 'Expense Details',
  description: 'One row per expense within a date range.',
  category: 'expenses',
  keywords: ['expenses', 'details', 'vendor', 'category'],
  grain: 'expense',
  period: {
    kind: 'range',
    dateField: 'expense-date',
    default: 'this-month',
  },
  currencyMode: 'grouped',
  requires: { modules: ['expenses'] },
  columns: [
    {
      key: 'expense-id',
      label: 'Expense ID',
      type: 'id',
      align: 'left',
      defaultVisible: false,
      sortable: false,
      groupable: false,
    },
    {
      key: 'expense-number',
      label: 'Expense #',
      type: 'string',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
    {
      key: 'expense-date',
      label: 'Expense date',
      type: 'date',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
    {
      key: 'currency',
      label: 'Currency',
      type: 'enum',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: true,
    },
    {
      key: 'description',
      label: 'Description',
      type: 'string',
      align: 'left',
      defaultVisible: true,
      sortable: false,
      groupable: false,
    },
    {
      key: 'reference-number',
      label: 'Reference',
      type: 'string',
      align: 'left',
      defaultVisible: false,
      sortable: true,
      groupable: false,
    },
    {
      key: 'total',
      label: 'Total',
      type: 'money',
      align: 'right',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
  ],
  filters: [],
  defaultSort: [{ field: 'expense-date', direction: 'desc' }],
  groupings: ['currency'],
  capabilities,
  drilldowns: ['expense-id'],
  inclusion:
    'Expenses with accounting status POSTED and expense date in the range. DRAFT and VOID expenses are excluded. Soft-deleted records are excluded.',
})

// ─── Expenses by Category ─────────────────────────────────────────────────────

export const expensesByCategoryReport = defineReport({
  key: 'expenses-by-category',
  version: 1,
  name: 'Expenses by Category',
  description: 'Total expenses grouped by chart-of-accounts category.',
  category: 'expenses',
  keywords: ['expenses', 'category', 'accounts', 'breakdown'],
  grain: 'category',
  period: {
    kind: 'range',
    dateField: 'expense-date',
    default: 'this-month',
  },
  currencyMode: 'grouped',
  requires: { modules: ['expenses'] },
  columns: [
    {
      key: 'category-id',
      label: 'Category ID',
      type: 'id',
      align: 'left',
      defaultVisible: false,
      sortable: false,
      groupable: false,
    },
    {
      key: 'category-name',
      label: 'Category',
      type: 'string',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: true,
    },
    {
      key: 'currency',
      label: 'Currency',
      type: 'enum',
      align: 'left',
      defaultVisible: true,
      sortable: true,
      groupable: true,
    },
    {
      key: 'expense-count',
      label: 'Expenses',
      type: 'number',
      align: 'right',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
    {
      key: 'total',
      label: 'Total',
      type: 'money',
      align: 'right',
      defaultVisible: true,
      sortable: true,
      groupable: false,
    },
  ],
  filters: [],
  defaultSort: [{ field: 'total', direction: 'desc' }],
  groupings: ['category-name', 'currency'],
  capabilities,
  drilldowns: ['category-id'],
  inclusion:
    'Expenses with accounting status POSTED and expense date in the range, grouped by their chart-of-accounts line category. DRAFT and VOID expenses are excluded. Soft-deleted records are excluded.',
})

// ─── Exports ──────────────────────────────────────────────────────────────────

export const expensesReportDefinitions = [
  expenseDetailsReport,
  expensesByCategoryReport,
] as const
