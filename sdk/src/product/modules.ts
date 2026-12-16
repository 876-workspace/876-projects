import type { ProductModuleDefinition } from '../types/product.js'

/** Canonical Projects capabilities, independent of any host application registry. */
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
  goals: {
    key: 'goals',
    label: 'Goals',
    description: 'Plan goals, acceptance criteria, and goal lifecycle.',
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
  fleet: {
    key: 'fleet',
    label: 'Fleet',
    description:
      'See the full machine board and manage the queue, reservations and cleanup.',
  },
  usageDashboards: {
    key: 'usage-dashboards',
    label: 'Usage dashboards',
    description: 'Review AI account usage, limits and history in full.',
  },
  agentRouting: {
    key: 'agent-routing',
    label: 'Agent routing',
    description:
      'Choose which harness and model each agent role is routed to.',
  },
  gitDiffs: {
    key: 'git-diffs',
    label: 'Git diffs',
    description: 'List the files changed by a pull request.',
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
    description:
      'Maintain project knowledge, Docs revisions, and software documentation.',
  },
  projectFinance: {
    key: 'project-finance',
    label: 'Project Finance',
    description:
      'Plan project budgets, costs, and contextual financial analysis.',
  },
  clientPortal: {
    key: 'client-portal',
    label: 'Client Portal',
    description:
      'Control external project access and client-visible resources.',
  },
  customers: {
    key: 'customers',
    label: 'Customers',
    description: 'Manage customer engagements, agreements, and delivery.',
  },
  deliveryLibrary: {
    key: 'delivery-library',
    label: 'Delivery Library',
    description:
      'Manage delivery offerings, capabilities, price links, starters, and engagement selections.',
  },
  customData: {
    key: 'custom-data',
    label: 'Custom Data',
    description:
      'Create organization-owned Custom Modules, records, and layouts.',
  },
} as const satisfies Record<string, ProductModuleDefinition>

export const DELIVERY_MODULE_KEY = PROJECTS_MODULES.delivery.key

export const DELIVERY_MODULE_DEFINITION = {
  key: DELIVERY_MODULE_KEY,
  label: PROJECTS_MODULES.delivery.label,
  description: PROJECTS_MODULES.delivery.description,
  optional: true,
  enabledByDefault: true,
} as const
