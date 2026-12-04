import { defineReport } from '../definition.js'
import {
  CHARTABLE,
  EXPORTABLE,
  column,
  filter,
  groupable,
  labelFor,
  requiredPeriod,
  sum,
} from './columns.js'

const timeReport = {
  ...requiredPeriod('started-at'),
  category: 'time',
  permission: 'projects.view',
  scopes: ['organization', 'project', 'user'] as (
    'organization' | 'project' | 'user'
  )[],
  lifecycle: 'Time entries started in the period that are not deleted.',
  requires: { modules: ['reports', 'time-tracking'] },
}
const filters = [
  filter('project', 'Project', 'id'),
  filter('user', 'Person', 'id'),
  filter('issue', 'Issue', 'id'),
]

export const timeSummary = defineReport({
  ...timeReport,
  key: 'time-summary',
  name: 'Time summary',
  description: 'Billable and non-billable time by Project, person or Issue.',
  grain: 'One row per Project, person or Issue',
  columns: [
    groupable('project', 'Project ID', 'id'),
    labelFor('project', 'project-name', 'Project'),
    groupable('user', 'Person', 'id'),
    groupable('issue', 'Issue ID', 'id'),
    labelFor('issue', 'issue-label', 'Issue'),
    sum('billable-minutes', 'Billable minutes'),
    sum('non-billable-minutes', 'Non-billable minutes'),
    sum('total-minutes', 'Total minutes'),
  ],
  filters,
  defaultSort: [{ field: 'total-minutes', direction: 'desc' }],
  groupings: ['project', 'user', 'issue'],
  defaultGroup: ['project'],
  capabilities: CHARTABLE,
  reconciles: [],
})

export const timeDetails = defineReport({
  ...timeReport,
  key: 'time-details',
  name: 'Time details',
  description: 'Every time entry in the period.',
  grain: 'One row per time entry',
  columns: [
    column('id', 'Entry ID', 'id', { defaultVisible: false }),
    column('started-at', 'Started', 'date'),
    column('project', 'Project ID', 'id', { defaultVisible: false }),
    column('project-name', 'Project'),
    column('issue', 'Issue ID', 'id', { defaultVisible: false }),
    column('issue-label', 'Issue'),
    column('user', 'Person', 'id'),
    sum('minutes', 'Minutes'),
    column('billable', 'Billable', 'boolean'),
  ],
  filters: [...filters, filter('billable', 'Billable', 'boolean', ['eq'])],
  defaultSort: [{ field: 'started-at', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: [],
})
