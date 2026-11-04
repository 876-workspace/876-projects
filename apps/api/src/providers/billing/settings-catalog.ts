import { FINANCE_MODULES } from '@876/projects/shared/core/modules'
import { defineModuleCatalog } from '@876/projects/shared/core/settings/index'

const SHARED_FINANCE_MODULE_CATALOG = defineModuleCatalog([
  {
    ...FINANCE_MODULES.invoices,
    optional: true,
    enabledByDefault: true,
    preferences: [
      {
        key: 'hide-zero-value-lines',
        label: 'Hide zero-value lines',
        type: 'boolean',
        default: false,
        hint: 'Omit zero-amount lines from rendered invoices with a nonzero total.',
      },
    ],
  },
  {
    ...FINANCE_MODULES.quotes,
    optional: true,
    enabledByDefault: true,
    preferences: [
      {
        key: 'accepted-quote-conversion',
        label: 'Accepted quote conversion',
        type: 'enum',
        default: 'manual',
        hint: 'Choose whether accepting a quote only records the decision or also creates a draft invoice.',
        options: [
          { value: 'manual', label: 'Convert manually' },
          {
            value: 'draft-invoice-on-accept',
            label: 'Create a draft invoice on acceptance',
          },
        ],
      },
      {
        key: 'allow-editing-accepted',
        label: 'Allow editing accepted quotes',
        type: 'boolean',
        default: false,
        hint: 'Allow changes to accepted quotes before conversion.',
      },
      {
        key: 'hide-zero-value-lines',
        label: 'Hide zero-value lines',
        type: 'boolean',
        default: false,
        hint: 'Omit zero-amount lines from rendered quotes.',
      },
      {
        key: 'retain-customer-notes-on-conversion',
        label: 'Retain customer notes on conversion',
        type: 'boolean',
        default: true,
        hint: 'Copy quote notes into the invoice.',
      },
      {
        key: 'retain-terms-on-conversion',
        label: 'Retain terms on conversion',
        type: 'boolean',
        default: true,
        hint: 'Copy quote terms into the invoice.',
      },
    ],
  },
  {
    ...FINANCE_MODULES.payments,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.expenses,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.items,
    optional: true,
    enabledByDefault: true,
    preferences: [
      {
        key: 'product-variants',
        label: 'Product variants',
        type: 'boolean',
        default: false,
        hint: 'Allow goods to have multiple sellable versions such as size or color.',
      },
      {
        key: 'allow-duplicate-names',
        label: 'Allow duplicate names',
        type: 'boolean',
        default: false,
        hint: 'Require a unique SKU for each item when names may repeat.',
      },
    ],
  },
  {
    ...FINANCE_MODULES.salesReceipts,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.creditNotes,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.timeTracking,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.customers,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    key: 'general',
    label: 'General',
    description: 'Shared transaction entry preferences.',
    optional: false,
    enabledByDefault: true,
    preferences: [
      {
        key: 'salesperson-field',
        label: 'Salesperson field',
        type: 'boolean',
        default: true,
        hint: 'Allow a salesperson on sales documents that support one.',
      },
      {
        key: 'adjustment-field',
        label: 'Adjustment field',
        type: 'boolean',
        default: true,
        hint: 'Allow invoice adjustments.',
      },
      {
        key: 'shipping-charge-field',
        label: 'Shipping charge field',
        type: 'boolean',
        default: true,
        hint: 'Allow invoice shipping charges.',
      },
      {
        key: 'discount-mode',
        label: 'Discount mode',
        type: 'enum',
        // Both locations stay open by default: invoices already accepted a
        // document-level discount, so a narrower default would reject calls
        // that worked before this preference existed.
        default: 'line-and-transaction',
        hint: 'Choose where sales document discounts are entered.',
        options: [
          {
            value: 'line-and-transaction',
            label: 'Line and transaction discounts',
          },
          { value: 'none', label: 'No discounts' },
          { value: 'line', label: 'Line discounts' },
          { value: 'transaction', label: 'Transaction discounts' },
        ],
      },
    ],
  },
  {
    ...FINANCE_MODULES.reports,
    optional: false,
    enabledByDefault: true,
    preferences: [
      {
        key: 'timezone',
        label: 'Reporting timezone',
        type: 'string',
        default: 'America/Jamaica',
        hint: 'IANA timezone used to bucket sales, cash, and receivables reports.',
      },
      {
        key: 'fiscal-year-start-month',
        label: 'Fiscal year start month',
        type: 'integer',
        default: 1,
        min: 1,
        max: 12,
        hint: 'Calendar month (1–12) the fiscal year starts in.',
      },
    ],
  },
  {
    key: 'crm',
    label: 'CRM',
    description:
      'Enable the future organization-owned CRM workspace inside finance apps.',
    optional: true,
    enabledByDefault: false,
    preferences: [],
  },
])

const BILLING_ONLY_MODULE_CATALOG = defineModuleCatalog([
  {
    ...FINANCE_MODULES.salesOrders,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.subscriptions,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.banking,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.purchases,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    ...FINANCE_MODULES.payroll,
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
  {
    key: 'price-lists',
    label: 'Price lists',
    description:
      'Maintain alternate item pricing for customer and sales contexts.',
    optional: true,
    // Opt-in, matching Zoho, where price lists are switched on under
    // Settings -> Preferences -> Items before the section appears at all.
    // Most organizations sell at one rate and should never meet the concept.
    enabledByDefault: false,
    preferences: [],
  },
  {
    key: 'discounts',
    label: 'Discounts',
    description: 'Configure discounts used across sales and recurring billing.',
    optional: true,
    enabledByDefault: true,
    preferences: [],
  },
])

export const INVOICE_MODULE_CATALOG = SHARED_FINANCE_MODULE_CATALOG

export const BILLING_MODULE_CATALOG = defineModuleCatalog([
  ...SHARED_FINANCE_MODULE_CATALOG,
  ...BILLING_ONLY_MODULE_CATALOG,
])
