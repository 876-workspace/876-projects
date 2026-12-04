import { defineReport } from '../definition.js'
import {
  CHARTABLE,
  EXPORTABLE,
  NO_PERIOD,
  column,
  filter,
  requiredPeriod,
  sum,
} from './columns.js'

const projectReport = {
  category: 'projects',
  permission: 'projects.view',
}
const project = [
  column('project', 'Project ID', 'id', { defaultVisible: false }),
  column('project-name', 'Project'),
]

export const projectHealth = defineReport({
  ...projectReport,
  ...NO_PERIOD,
  key: 'project-health',
  name: 'Project health',
  description: 'Which Projects are on track, at risk or off track.',
  scopes: ['organization', 'project', 'team'],
  grain: 'One row per Project',
  lifecycle:
    'Projects that are not archived. Progress counts completed Issues out of all Issues that are not canceled.',
  requires: { modules: ['reports', 'projects'] },
  columns: [
    ...project,
    column('health', 'Health', 'enum'),
    column('progress-percent', 'Progress', 'percent'),
    sum('overdue', 'Overdue'),
    sum('open-items', 'Open Issues'),
    column('budget-consumed-percent', 'Budget used', 'percent'),
  ],
  filters: [filter('health', 'Health', 'enum')],
  defaultSort: [{ field: 'project-name', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: ['project-completion'],
})

export const projectProgressReport = defineReport({
  ...projectReport,
  ...NO_PERIOD,
  key: 'project-progress',
  name: 'Project progress',
  description: 'Scope and completion of every Project.',
  scopes: ['organization', 'project', 'team'],
  grain: 'One row per Project',
  lifecycle:
    'Projects that are not archived. Scope is every Issue that is not deleted and not canceled.',
  requires: { modules: ['reports', 'projects', 'issues'] },
  columns: [
    ...project,
    column('status', 'Status', 'enum'),
    column('health', 'Health', 'enum'),
    sum('scope', 'Scope'),
    sum('completed', 'Completed'),
    sum('started', 'Started'),
    sum('not-started', 'Not started'),
    sum('canceled', 'Canceled'),
    column('completion-percent', 'Completion', 'percent'),
  ],
  filters: [
    filter('status', 'Status', 'enum'),
    filter('health', 'Health', 'enum'),
  ],
  defaultSort: [{ field: 'project-name', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: ['project-scope', 'project-completion'],
})

export const goalProgressReport = defineReport({
  ...projectReport,
  ...NO_PERIOD,
  key: 'goal-progress',
  name: 'Goal progress',
  description: 'How far each Goal has come.',
  scopes: ['organization', 'project'],
  grain: 'One row per Goal',
  lifecycle:
    'Goals that are not deleted, with their own Issues that are not deleted, archived or canceled.',
  requires: { modules: ['reports', 'goals'] },
  columns: [
    column('goal', 'Goal ID', 'id', { defaultVisible: false }),
    column('goal-key', 'Key'),
    column('goal-name', 'Goal'),
    ...project,
    column('status', 'Status', 'enum'),
    column('owner', 'Owner', 'id'),
    column('target-date', 'Target', 'date'),
    sum('issues', 'Issues'),
    sum('completed', 'Completed'),
    column('completion-percent', 'Completion', 'percent'),
  ],
  filters: [
    filter('status', 'Status', 'enum'),
    filter('project', 'Project', 'id'),
  ],
  defaultSort: [{ field: 'goal-name', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: ['goals-open'],
})

export const budgetVariance = defineReport({
  ...requiredPeriod('started-at'),
  key: 'budget-variance',
  name: 'Budget variance',
  description: 'Budget against actual cost and hours for each Project.',
  category: 'finance',
  permission: 'projects.view',
  scopes: ['organization', 'project'],
  grain: 'One row per Project',
  lifecycle:
    'Projects that are not archived, with time entries started in the period priced at the recorded rates. Amounts are in minor units of the Project currency and are never added across currencies.',
  requires: { modules: ['reports', 'project-finance', 'time-tracking'] },
  columns: [
    ...project,
    column('currency', 'Currency'),
    column('budget-minor', 'Budget', 'money'),
    column('actual-cost-minor', 'Actual cost', 'money'),
    column('variance-minor', 'Variance', 'money'),
    column('budget-minutes', 'Budget minutes', 'number'),
    sum('actual-minutes', 'Actual minutes'),
  ],
  filters: [filter('currency', 'Currency')],
  defaultSort: [{ field: 'project-name', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: [],
})

export const delivery = defineReport({
  ...requiredPeriod('deployed-at'),
  key: 'delivery',
  name: 'Delivery',
  description:
    'Deployment frequency, lead time, change failure rate and time to restore.',
  category: 'delivery',
  permission: 'projects.view',
  scopes: ['organization', 'project'],
  grain: 'One row per week of the period',
  lifecycle:
    'Finished production deployments in the period. The four delivery figures are totals and need at least three samples.',
  requires: { modules: ['reports', 'projects'] },
  columns: [
    column('week-start', 'Week starting', 'date'),
    sum('deployments', 'Succeeded deployments'),
    sum('failures', 'Failed or regressed'),
  ],
  filters: [filter('release-unit', 'Release unit', 'string', ['eq'])],
  defaultSort: [{ field: 'week-start', direction: 'asc' }],
  capabilities: { ...EXPORTABLE, chart: true },
  reconciles: [],
})
