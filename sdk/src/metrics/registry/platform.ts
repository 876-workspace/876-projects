import { defineMetric, type MetricDefinition } from '../definition.js'

const platform: Omit<
  MetricDefinition,
  'key' | 'name' | 'description' | 'dateField' | 'inclusion'
> = {
  owner: 'projects',
  category: 'platform',
  scopes: ['platform'],
  unit: 'count',
  temporal: 'flow',
  currencyMode: 'none',
  dimensions: [],
  granularities: [],
  defaultPeriod: 'last-30-days',
  comparison: true,
  direction: 'neutral',
  permission: 'projects.platform.manage',
}

export const organizationsActive = defineMetric({
  ...platform,
  key: 'organizations-active',
  name: 'Organizations using Projects',
  description:
    'How many organizations recorded Issue activity or an agent session in the period.',
  dateField: 'activity-at',
  inclusion:
    'An organization counts once when it has at least one Issue event or one agent session whose time falls in the period. Platform scope only; the count never names an organization.',
})

export const usersActive = defineMetric({
  ...platform,
  key: 'users-active',
  name: 'Active users',
  description: 'How many people acted on Issues in the period.',
  dateField: 'activity-at',
  inclusion:
    'A person counts once when they made at least one Issue event in the period, across all organizations. Agents and system actors are not counted. Platform scope only.',
})

export const executionsRecorded = defineMetric({
  ...platform,
  key: 'executions-recorded',
  name: 'Agent sessions recorded',
  description: 'How many agent sessions were recorded in the period.',
  dateField: 'created-at',
  inclusion:
    'Executions whose creation time falls in the period, whatever their status now, across all organizations. Platform scope only.',
})
