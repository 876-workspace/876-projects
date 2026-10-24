import type { AppModuleDefinition, AppModuleRegistry } from './types/modules'

export type {
  AppModuleDefinition,
  AppModuleKey,
  AppModuleRegistry,
} from './types/modules'

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

export function defineAppModuleRegistry<
  const TApp extends string,
  const TModules extends readonly AppModuleDefinition[],
>(input: { app: TApp; modules: TModules }): AppModuleRegistry<TApp, TModules> {
  const keys = new Set<string>()

  for (const definition of input.modules) {
    if (!KEY_PATTERN.test(definition.key))
      throw new Error(`Invalid module key: ${definition.key}`)
    if (keys.has(definition.key))
      throw new Error(`Duplicate module key: ${definition.key}`)
    if (!definition.label.trim())
      throw new Error(`Module ${definition.key} must have a label`)
    if (!definition.description.trim())
      throw new Error(`Module ${definition.key} must have a description`)

    keys.add(definition.key)
    Object.freeze(definition)
  }

  Object.freeze(input.modules)
  return Object.freeze(input)
}

/**
 * Cross-domain module identity shared by more than one product plane.
 *
 * These definitions name capabilities without moving their business ownership.
 * Requests remains CRM-owned even when Billing and Invoice project it as a
 * commercial application module.
 */
export const SHARED_APP_MODULES = {
  requests: {
    key: 'requests',
    label: 'Requests',
    description: 'Track and manage customer requests.',
  },
} as const satisfies Record<string, AppModuleDefinition>

/**
 * Finance module identity shared by two or more real architectural planes.
 *
 * Settings-only definitions remain at their product owner until another real
 * plane needs the same stable identity. Do not grow this object for speculative
 * future reuse.
 */
export const FINANCE_MODULES = {
  invoices: {
    key: 'invoices',
    label: 'Invoices',
    description: 'Create, issue, and manage customer invoices.',
  },
  quotes: {
    key: 'quotes',
    label: 'Quotes',
    description:
      'Prepare customer quotes before converting approved work into invoices.',
  },
  salesOrders: {
    key: 'sales-orders',
    label: 'Sales orders',
    description:
      'Manage customer order commitments before invoicing or operational fulfillment.',
  },
  payments: {
    key: 'payments',
    label: 'Payments',
    description: 'Record and reconcile customer payments against receivables.',
  },
  expenses: {
    key: 'expenses',
    label: 'Expenses',
    description: 'Track business expenses and supporting transaction details.',
  },
  items: {
    key: 'items',
    label: 'Items',
    description: 'Manage the products and services used on finance documents.',
  },
  salesReceipts: {
    key: 'sales-receipts',
    label: 'Sales receipts',
    description:
      'Record paid sales where payment is collected at the time of sale.',
  },
  creditNotes: {
    key: 'credit-notes',
    label: 'Credit notes',
    description:
      'Issue credits that reduce customer balances or invoice amounts.',
  },
  timeTracking: {
    key: 'time-tracking',
    label: 'Time tracking',
    description: 'Track billable and non-billable time for customer work.',
  },
  customers: {
    key: 'customers',
    label: 'Customers',
    description:
      'Manage customer billing identities and finance relationships.',
  },
  subscriptions: {
    key: 'subscriptions',
    label: 'Subscriptions',
    description:
      'Manage recurring customer billing and subscription lifecycles.',
  },
  banking: {
    key: 'banking',
    label: 'Banking',
    description: 'Track bank accounts and reconcile financial activity.',
  },
  purchases: {
    key: 'purchases',
    label: 'Purchases',
    description: 'Track vendor purchases and business spending.',
  },
  payroll: {
    key: 'payroll',
    label: 'Payroll',
    description: 'Manage payroll-related financial activity.',
  },
  reports: {
    key: 'reports',
    label: 'Reports',
    description: 'Review sales, cash, receivables, and subscription reports.',
  },
} as const satisfies Record<string, AppModuleDefinition>

/** Stable product capability identity for 876 Projects. */
export const PROJECTS_MODULES = {
  projects: {
    key: 'projects',
    label: 'Projects',
    description: 'Plan and manage projects and their work streams.',
  },
  issues: {
    key: 'issues',
    label: 'Issues',
    description: 'Track project issues, status, priority, and delivery work.',
  },
  teams: {
    key: 'teams',
    label: 'Teams',
    description: 'Organize work ownership and Team membership.',
  },
  milestones: {
    key: 'milestones',
    label: 'Milestones',
    description: 'Plan milestones, acceptance criteria, and milestone lifecycle.',
  },
  cycles: {
    key: 'cycles',
    label: 'Cycles',
    description: 'Plan recurring execution periods and cycle work.',
  },
  calendar: {
    key: 'calendar',
    label: 'Calendar',
    description: 'Manage calendar events and visualize project schedules.',
  },
  timeTracking: {
    key: 'time-tracking',
    label: 'Time Tracking',
    description: 'Track timers, time entries, timesheets, and worked time.',
  },
  reports: {
    key: 'reports',
    label: 'Reports',
    description: 'Review project delivery, throughput, and progress reporting.',
  },
  delivery: {
    key: 'delivery',
    label: 'Delivery',
    description:
      'Plan implementation runs, dispatch agent briefs, and verify delivery work.',
  },
  automation: {
    key: 'automation',
    label: 'Automation',
    description: 'Configure automation rules and workflow-triggered actions.',
  },
  integrations: {
    key: 'integrations',
    label: 'Integrations',
    description: 'Connect external providers and synchronize project work.',
  },
  documentation: {
    key: 'documentation',
    label: 'Documentation',
    description: 'Maintain project knowledge, Docs revisions, and software documentation.',
  },
  projectFinance: {
    key: 'project-finance',
    label: 'Project Finance',
    description: 'Plan project budgets, costs, and contextual financial analysis.',
  },
  clientPortal: {
    key: 'client-portal',
    label: 'Client Portal',
    description: 'Control external project access and client-visible resources.',
  },
  customData: {
    key: 'custom-data',
    label: 'Custom Data',
    description: 'Create organization-owned Custom Modules, records, and layouts.',
  },
} as const satisfies Record<string, AppModuleDefinition>

/** Stable product capability identity for 876 Couriers. */
export const COURIERS_MODULES = {
  customerPortal: {
    key: 'customer-portal',
    label: 'Customer portal',
    description:
      'Give customers access to their courier accounts and shipments.',
  },
  deliveries: {
    key: 'deliveries',
    label: 'Deliveries',
    description: 'Manage courier deliveries and delivery status.',
  },
  preAlerts: {
    key: 'pre-alerts',
    label: 'Pre-alerts',
    description: 'Manage customer pre-alerts for incoming packages.',
  },
  packages: {
    key: 'packages',
    label: 'Packages',
    description: 'Track packages through warehouse and delivery operations.',
  },
  customers: {
    key: 'customers',
    label: 'Customers',
    description: 'Manage courier customer accounts and delivery details.',
  },
} as const satisfies Record<string, AppModuleDefinition>

/** Canonical 876 Shop module identity and product vocabulary. */
export const COMMERCE_MODULES = {
  customers: {
    key: 'customers',
    label: 'Customers',
    description: 'Manage shop customer profiles and account relationships.',
  },
  products: {
    key: 'products',
    label: 'Products',
    description: 'Manage products, variants, and collections.',
  },
  orders: {
    key: 'orders',
    label: 'Orders',
    description: 'Manage customer orders and their lifecycle.',
  },
  discounts: {
    key: 'discounts',
    label: 'Discounts',
    description: 'Manage discount codes, coupons, and promotions.',
  },
  analytics: {
    key: 'analytics',
    label: 'Analytics',
    description: 'Review shop performance, sales metrics, and reports.',
  },
  onlineStore: {
    key: 'online-store',
    label: 'Online store',
    description: 'Manage the online storefront, themes, content, and domains.',
  },
  pointOfSale: {
    key: 'point-of-sale',
    label: 'Point of sale',
    description: 'Manage in-person sales and point-of-sale operations.',
  },
} as const satisfies Record<string, AppModuleDefinition>

export const EVENTS_MODULES = {
  events: {
    key: 'events',
    label: 'Events',
    description: 'Create, publish and manage events.',
  },
  venues: {
    key: 'venues',
    label: 'Venues',
    description: 'Manage venues and event locations.',
  },
  tickets: {
    key: 'tickets',
    label: 'Tickets',
    description: 'Configure ticket types, inventory and admission.',
  },
} as const satisfies Record<string, AppModuleDefinition>

export const EVENTS_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-events',
  modules: [
    EVENTS_MODULES.events,
    EVENTS_MODULES.venues,
    EVENTS_MODULES.tickets,
    FINANCE_MODULES.customers,
    SHARED_APP_MODULES.requests,
  ],
})

export const EVENTS_COMMERCIAL_MODULE_KEYS = [
  'events',
  'venues',
  'tickets',
  'customers',
  'requests',
] as const

export const INVOICE_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-invoice',
  modules: [
    FINANCE_MODULES.invoices,
    FINANCE_MODULES.quotes,
    FINANCE_MODULES.payments,
    FINANCE_MODULES.expenses,
    FINANCE_MODULES.items,
    FINANCE_MODULES.salesReceipts,
    FINANCE_MODULES.timeTracking,
    FINANCE_MODULES.customers,
    SHARED_APP_MODULES.requests,
  ],
})

export const BILLING_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-billing',
  modules: [
    ...INVOICE_MODULE_REGISTRY.modules,
    FINANCE_MODULES.salesOrders,
    FINANCE_MODULES.subscriptions,
    FINANCE_MODULES.banking,
    FINANCE_MODULES.purchases,
    FINANCE_MODULES.payroll,
  ],
})

export const PROJECTS_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-projects',
  modules: [
    PROJECTS_MODULES.projects,
    PROJECTS_MODULES.issues,
    PROJECTS_MODULES.teams,
    PROJECTS_MODULES.milestones,
    PROJECTS_MODULES.cycles,
    PROJECTS_MODULES.calendar,
    PROJECTS_MODULES.timeTracking,
    PROJECTS_MODULES.reports,
    PROJECTS_MODULES.delivery,
    PROJECTS_MODULES.automation,
    PROJECTS_MODULES.integrations,
    PROJECTS_MODULES.documentation,
    PROJECTS_MODULES.projectFinance,
    PROJECTS_MODULES.clientPortal,
    PROJECTS_MODULES.customData,
  ],
})

export const COURIERS_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-couriers',
  modules: [
    COURIERS_MODULES.customerPortal,
    COURIERS_MODULES.deliveries,
    COURIERS_MODULES.preAlerts,
    COURIERS_MODULES.packages,
    COURIERS_MODULES.customers,
  ],
})

export const COMMERCE_MODULE_REGISTRY = defineAppModuleRegistry({
  app: '876-commerce',
  modules: [
    COMMERCE_MODULES.customers,
    COMMERCE_MODULES.products,
    COMMERCE_MODULES.orders,
    COMMERCE_MODULES.discounts,
    COMMERCE_MODULES.analytics,
    COMMERCE_MODULES.onlineStore,
    COMMERCE_MODULES.pointOfSale,
  ],
})

/**
 * Modules that may be materialized into Core's commercial entitlement plane.
 * Canonical identity alone never makes a capability plan-selectable.
 *
 * Invoice currently has no competing aggregate commercial taxonomy, so its
 * implemented registry modules can be sold directly.
 *
 * Billing is intentionally narrower: only canonical definitions that exactly
 * match its existing effective commercial gates are materialized here. Sales
 * and documents remain explicit legacy aggregates in the plan seed; granular
 * Billing identities such as `invoices`, `quotes`, `payments`, `customers`, and
 * `sales-orders` must not appear as selectable Billing plan grants until runtime
 * entitlement enforcement is wired to those exact keys.
 *
 * Requests is deliberately present in both projections because this work wires
 * its exact app-scoped feature gate in both finance hosts.
 *
 * Projects materializes every canonical module because each now has a real
 * runtime gate: the API session tier intersects commercial entitlement with
 * organization module state, and service routes enforce the owning module.
 * Commerce materializes all seven Shop modules for its free plan. Couriers
 * materializes every canonical module because each has a current entitlement
 * meaning in its product surface.
 */
export const INVOICE_COMMERCIAL_MODULE_KEYS = [
  'invoices',
  'quotes',
  'payments',
  'expenses',
  'items',
  'sales-receipts',
  'time-tracking',
  'customers',
  'requests',
] as const

export const BILLING_COMMERCIAL_MODULE_KEYS = [
  'subscriptions',
  'purchases',
  'banking',
  'payroll',
  'requests',
] as const

export const PROJECTS_COMMERCIAL_MODULE_KEYS = [
  'projects',
  'issues',
  'teams',
  'milestones',
  'cycles',
  'calendar',
  'time-tracking',
  'reports',
  'delivery',
  'automation',
  'integrations',
  'documentation',
  'project-finance',
  'client-portal',
  'custom-data',
] as const

export const COURIERS_COMMERCIAL_MODULE_KEYS = [
  'customer-portal',
  'deliveries',
  'pre-alerts',
  'packages',
  'customers',
] as const

/** Shop modules are sellable and included in the Commerce free plan. */
export const COMMERCE_COMMERCIAL_MODULE_KEYS = [
  'customers',
  'products',
  'orders',
  'discounts',
  'analytics',
  'online-store',
  'point-of-sale',
] as const

export const APP_MODULE_REGISTRIES = {
  '876-events': EVENTS_MODULE_REGISTRY,
  '876-billing': BILLING_MODULE_REGISTRY,
  '876-invoice': INVOICE_MODULE_REGISTRY,
  '876-projects': PROJECTS_MODULE_REGISTRY,
  '876-couriers': COURIERS_MODULE_REGISTRY,
  '876-commerce': COMMERCE_MODULE_REGISTRY,
} as const

export type RegisteredModuleApp = keyof typeof APP_MODULE_REGISTRIES

export function getAppModuleRegistry(
  app: string
): AppModuleRegistry | undefined {
  if (!Object.hasOwn(APP_MODULE_REGISTRIES, app)) return undefined
  return APP_MODULE_REGISTRIES[app as RegisteredModuleApp]
}

export function findAppModule(
  app: string,
  key: string
): AppModuleDefinition | undefined {
  return getAppModuleRegistry(app)?.modules.find((module) => module.key === key)
}
