import { defineMetric, type MetricDefinition } from '../definition.js'

const snapshot: Omit<
  MetricDefinition,
  | 'key'
  | 'name'
  | 'description'
  | 'scopes'
  | 'dimensions'
  | 'direction'
  | 'inclusion'
> = {
  owner: 'projects',
  category: 'projects',
  unit: 'count',
  temporal: 'snapshot',
  dateField: null,
  currencyMode: 'none',
  granularities: [],
  defaultPeriod: null,
  comparison: false,
  permission: 'projects.view',
  requires: { modules: ['projects'] },
}

export const projectScope = defineMetric({
  ...snapshot,
  key: 'project-scope',
  name: 'Project scope',
  description: 'How many Issues the Project is delivering.',
  scopes: ['project'],
  dimensions: [],
  direction: 'neutral',
  requires: { modules: ['projects', 'issues'] },
  inclusion:
    'All Issues of the Project that are not deleted and not canceled, finished or not; the same total the Project progress shows.',
})

export const projectCompletion = defineMetric({
  ...snapshot,
  key: 'project-completion',
  name: 'Project completion',
  description: 'The share of the Project’s Issues that are finished.',
  scopes: ['project'],
  unit: 'percent',
  dimensions: [],
  direction: 'up-is-good',
  requires: { modules: ['projects', 'issues'] },
  inclusion:
    'Completed Issues divided by all Issues of the Project that are not deleted and not canceled, as the Project progress shows. Unavailable when the Project has no Issues to measure.',
})

export const projectsActive = defineMetric({
  ...snapshot,
  key: 'projects-active',
  name: 'Active Projects',
  description: 'How many Projects are planned or under way.',
  scopes: ['organization', 'team', 'platform'],
  dimensions: [{ key: 'status', label: 'Status' }],
  direction: 'neutral',
  inclusion:
    'Projects with status planned or active that are not archived. A team scope counts the Projects the Team owns as their lead Team.',
})

export const projectsAtRisk = defineMetric({
  ...snapshot,
  key: 'projects-at-risk',
  name: 'Projects at risk',
  description: 'How many unfinished Projects are at risk or off track.',
  scopes: ['organization', 'team'],
  dimensions: [{ key: 'health', label: 'Health' }],
  direction: 'down-is-good',
  inclusion:
    'Projects that are not archived, not completed and not canceled, with health at-risk or off-track. A team scope counts the Projects the Team owns as their lead Team.',
})
