import { PROJECTS_MODULES } from './product/modules.js'

type ModuleKey = (typeof PROJECTS_MODULES)[keyof typeof PROJECTS_MODULES]['key']
type ModuleSetup = {
  steps: readonly string[]
  /** Existing organization-level preference definitions, not a second store. */
  preferenceKeys: readonly string[]
  /** Only link to a verified workspace route. Some setup is on a Project. */
  href: string
  permission: string
}

export const PROJECTS_MODULE_SETUP = {
  projects: {
    steps: [
      'Create a project or choose an existing project.',
      'Review planning defaults for the workspace.',
    ],
    preferenceKeys: ['plans.detailLevel', 'planning.completenessCheck'],
    href: '/projects',
    permission: 'projects.view',
  },
  issues: {
    steps: [
      'Review work item types and workflow states.',
      'Create a test issue in a project you own.',
    ],
    preferenceKeys: [],
    href: '/settings/workflows',
    permission: 'settings.edit',
  },
  teams: {
    steps: ['Create a team.', 'Review team membership and who can manage it.'],
    preferenceKeys: [],
    href: '/settings/teams',
    permission: 'projects.view',
  },
  goals: {
    steps: [
      'Review whether your planning uses Goals.',
      'Create a goal in a project.',
    ],
    preferenceKeys: ['planning.useGoals'],
    href: '/goals',
    permission: 'projects.view',
  },
  cycles: {
    steps: [
      'Review cycle usage.',
      'Set a team’s cycle schedule from its settings.',
    ],
    preferenceKeys: ['planning.useCycles'],
    href: '/cycles',
    permission: 'projects.view',
  },
  calendar: {
    steps: [
      'Review the workspace calendar.',
      'Create a sample event with the correct timezone.',
    ],
    preferenceKeys: [],
    href: '/calendar',
    permission: 'projects.view',
  },
  'time-tracking': {
    steps: [
      'Review time tracking access.',
      'Record a sample entry in a project.',
    ],
    preferenceKeys: [],
    href: '/time',
    permission: 'projects.view',
  },
  reports: {
    steps: [
      'Choose the reporting style you want.',
      'Review the first run report.',
    ],
    preferenceKeys: ['reports.style'],
    href: '/reports',
    permission: 'projects.view',
  },
  delivery: {
    steps: [
      'Review brief and delegation preferences.',
      'Create a brief and verify the route before launching work.',
    ],
    preferenceKeys: ['briefs.detailLevel', 'delegation.autoFallback'],
    href: '/settings/agents',
    permission: 'settings.view',
  },
  fleet: {
    steps: [
      'Connect a machine with the agent daemon.',
      'Review the queue before launching work.',
    ],
    preferenceKeys: [],
    href: '/fleet',
    permission: 'projects.view',
  },
  'usage-dashboards': {
    steps: [
      'Connect an AI account.',
      'Review its limits and the latest readings.',
    ],
    preferenceKeys: [],
    href: '/fleet/usage',
    permission: 'projects.view',
  },
  'agent-routing': {
    steps: [
      'Review the current routing policy with eight76 routing show.',
      'Set the harness order and role routes.',
    ],
    preferenceKeys: [],
    href: '/settings/agents',
    permission: 'settings.view',
  },
  'git-diffs': {
    steps: [
      'Connect a GitHub repository.',
      'Open a pull request and list its changed files.',
    ],
    preferenceKeys: [],
    href: '/settings/github',
    permission: 'projects.view',
  },
  automation: {
    steps: ['Create an automation rule.', 'Dry-run it before enabling it.'],
    preferenceKeys: [],
    href: '/settings/automation',
    permission: 'settings.edit',
  },
  integrations: {
    steps: [
      'Review GitHub connections.',
      'Verify a repository mapping before enabling sync.',
    ],
    preferenceKeys: [],
    href: '/settings/github',
    permission: 'projects.view',
  },
  documentation: {
    steps: [
      'Review documentation depth and approval settings.',
      'Create a project document.',
    ],
    preferenceKeys: ['docs.depth', 'docs.approval'],
    href: '/docs',
    permission: 'projects.view',
  },
  'project-finance': {
    steps: [
      'Open Finance in a project.',
      'Review the currency and funding assumptions before entering a budget.',
    ],
    preferenceKeys: [],
    href: '/projects',
    permission: 'projects.view',
  },
  'client-portal': {
    steps: [
      'Open Client Portal in a project.',
      'Review access and preview client visibility before sharing.',
    ],
    preferenceKeys: [],
    href: '/projects',
    permission: 'projects.view',
  },
  customers: {
    steps: [
      'Link a customer to a project.',
      'Review the customer and engagement details.',
    ],
    preferenceKeys: [],
    href: '/x/customers',
    permission: 'projects.view',
  },
  'delivery-library': {
    steps: [
      'Define a draft offering and its capabilities.',
      'Review price links before using the offering.',
    ],
    preferenceKeys: [],
    href: '/x/delivery-library',
    permission: 'projects.view',
  },
  'custom-data': {
    steps: [
      'Create an organization-owned custom module.',
      'Review its field definitions and access before sharing.',
    ],
    preferenceKeys: [],
    href: '/settings/custom-modules',
    permission: 'settings.view',
  },
} as const satisfies Record<ModuleKey, ModuleSetup>

export const moduleSetupPreferenceKey = (module: string) =>
  `module-setup.${module}`
