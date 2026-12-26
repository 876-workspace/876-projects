import type { ListViewResourceKey } from '@876/projects/list-views'
import {
  moduleKeyOf,
  resourceKeySchema,
  type ModuleResourceKey,
} from '@876/projects/views'

type ListAccess = { module: string; permission: string }
type ListRule = ListAccess & {
  /** Enough inside one project, where the list is a tab of the project. */
  inProject?: string
}

const CUSTOMERS: ListRule = { module: 'customers', permission: 'projects.view' }

/** Who may open each list that runs on views; the same rule as its page. */
const LIST_ACCESS: Readonly<
  Record<Exclude<ListViewResourceKey, ModuleResourceKey>, ListRule>
> = {
  'projects.issues': { module: 'issues', permission: 'issues.view' },
  'projects.projects': { module: 'projects', permission: 'projects.view' },
  'projects.goals': { module: 'goals', permission: 'projects.view' },
  'projects.initiatives': { module: 'projects', permission: 'projects.view' },
  'projects.cycles': { module: 'cycles', permission: 'projects.view' },
  'projects.labels': { module: 'issues', permission: 'labels.view' },
  'projects.teams': { module: 'projects', permission: 'projects.view' },
  'projects.task-lists': { module: 'projects', permission: 'projects.view' },
  'projects.updates': { module: 'projects', permission: 'projects.view' },
  'projects.runs': {
    module: 'delivery',
    permission: 'delivery.view',
    inProject: 'projects.view',
  },
  'projects.plans': { module: 'delivery', permission: 'projects.view' },
  'projects.execution-reports': {
    module: 'delivery',
    permission: 'delivery.view',
  },
  'projects.decisions': { module: 'delivery', permission: 'projects.view' },
  'projects.releases': { module: 'projects', permission: 'projects.view' },
  'projects.reviews': { module: 'documentation', permission: 'projects.view' },
  'projects.verification': { module: 'delivery', permission: 'projects.view' },
  'projects.ai-models': { module: 'delivery', permission: 'delivery.view' },
  'projects.customers': CUSTOMERS,
  'projects.engagements': CUSTOMERS,
  'projects.client-requests': CUSTOMERS,
  'projects.approvals': CUSTOMERS,
  'projects.agreements': CUSTOMERS,
  'projects.customer-documents': CUSTOMERS,
  'projects.renewals': CUSTOMERS,
  'projects.time-entries': {
    module: 'time-tracking',
    permission: 'projects.view',
  },
  'projects.timesheets': {
    module: 'time-tracking',
    permission: 'projects.edit',
  },
  'projects.triage': { module: 'issues', permission: 'issues.view' },
  'projects.captures': { module: 'issues', permission: 'issues.view' },
  'projects.notifications': { module: 'projects', permission: 'projects.view' },
  'projects.users': { module: 'projects', permission: 'members.view' },
  'projects.webhook-deliveries': {
    module: 'integrations',
    permission: 'projects.view',
  },
  'projects.automation-runs': {
    module: 'automation',
    permission: 'settings.edit',
  },
}

/** The API also checks which roles a module is limited to. */
const MODULE_ACCESS: ListRule = {
  module: 'custom-data',
  permission: 'projects.view',
}

export function isListViewResource(
  value: string | null | undefined
): value is ListViewResourceKey {
  return Boolean(
    value &&
    (Object.hasOwn(LIST_ACCESS, value) ||
      (moduleKeyOf(value) !== null &&
        resourceKeySchema.safeParse(value).success))
  )
}

export function listAccess(
  resource: ListViewResourceKey,
  project?: string | null
): ListAccess {
  const { module, permission, inProject } =
    moduleKeyOf(resource) === null
      ? LIST_ACCESS[resource as keyof typeof LIST_ACCESS]
      : MODULE_ACCESS
  return { module, permission: (project && inProject) || permission }
}
