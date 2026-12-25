import type { ListViewResourceKey } from '@876/projects/list-views'

type ListAccess = { module: string; permission: string }
type ListRule = ListAccess & {
  /** Enough inside one project, where the list is a tab of the project. */
  inProject?: string
}

/** Who may open each list that runs on views; the same rule as its page. */
const LIST_ACCESS: Readonly<Record<ListViewResourceKey, ListRule>> = {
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
}

export function isListViewResource(
  value: string | null | undefined
): value is ListViewResourceKey {
  return Boolean(value && Object.hasOwn(LIST_ACCESS, value))
}

export function listAccess(
  resource: ListViewResourceKey,
  project?: string | null
): ListAccess {
  const { module, permission, inProject } = LIST_ACCESS[resource]
  return { module, permission: (project && inProject) || permission }
}
