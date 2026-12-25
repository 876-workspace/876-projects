import { PROJECT_HEALTHS, PROJECT_STATUSES } from '../../types.js'
import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  flagField,
  nameColumn,
  numberField,
  relationField,
  sentence,
  sortField,
  textField,
} from './fields.js'
import {
  isAnyOf,
  isTrue,
  LIST_VIEW_CAPABILITIES,
  listView,
} from './standard-view.js'

/** For views that mix statuses, where the badge tells them apart. */
const WITH_STATUS = [
  'name',
  'status',
  'health',
  'lead',
  'progress',
  'targetDate',
]

const statusView = (status: (typeof PROJECT_STATUSES)[number]) =>
  listView(
    status,
    `${sentence(status)} projects`,
    `Projects whose status is ${status}.`,
    [isAnyOf('status', status)]
  )

export const projectViews = defineResourceViews({
  resource: 'projects.projects',
  label: 'Projects',
  fields: [
    textField('Project', 'name', 'Name'),
    choiceField('Project', 'status', 'Status', PROJECT_STATUSES),
    choiceField('Project', 'health', 'Health', PROJECT_HEALTHS),
    relationField('People and teams', 'lead', 'Lead', 'person', {
      groupable: true,
    }),
    relationField('People and teams', 'team', 'Team'),
    relationField('People and teams', 'member', 'Member', 'person'),
    relationField('People and teams', 'customer', 'Customer', 'customer'),
    dateField('targetDate', 'Target date'),
    dateField('createdAt', 'Created'),
    numberField(
      'Progress',
      'updatedWithinDays',
      'Status update within (days)',
      { operators: ['equals'] }
    ),
    // The manual order people drag Projects into.
    sortField('Project', 'position', 'Manual order'),
    flagField('Progress', 'overdue', 'Overdue'),
    flagField('Progress', 'blocked', 'Blocked'),
    flagField('Progress', 'activeRun', 'Active run'),
    flagField('Progress', 'failedRun', 'Failed run'),
    flagField('Progress', 'verificationPending', 'Verification pending'),
    flagField('Progress', 'docsPending', 'Documentation pending'),
    flagField('Project', 'archived', 'Archived'),
  ],
  columns: [
    nameColumn('name', 'Project', 'name'),
    column('health', 'Health', 136, { field: 'health' }),
    extraColumn('status', 'Status', 136, { field: 'status' }),
    column('lead', 'Lead', 176, { field: 'lead' }),
    extraColumn('teams', 'Teams', 176, { field: 'team' }),
    column('progress', 'Progress', 160),
    column('targetDate', 'Target date', 136, { field: 'targetDate' }),
    extraColumn('activity', 'Activity', 160),
    extraColumn('verification', 'Verification', 160),
    extraColumn('docs', 'Documentation', 160),
    extraColumn('lastUpdate', 'Last update', 136),
  ],
  sortable: ['position', 'name', 'targetDate', 'createdAt'],
  defaultSort: [{ field: 'position', direction: 'asc' }],
  layouts: ['table', 'gallery', 'timeline'],
  systemViews: [
    listView(
      'active',
      'Active projects',
      'Projects that are planned or active.',
      [isAnyOf('status', 'planned', 'active')]
    ),
    statusView('planned'),
    statusView('paused'),
    statusView('completed'),
    statusView('canceled'),
    listView(
      'all',
      'All projects',
      'Every project you can see that is not archived.',
      undefined,
      { columns: WITH_STATUS }
    ),
    listView(
      'archived',
      'Archived projects',
      'Projects that were archived.',
      [isTrue('archived')],
      { columns: WITH_STATUS, placement: 'footer' }
    ),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
