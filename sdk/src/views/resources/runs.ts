import { RUN_STATUSES } from '../../delivery-enums.js'
import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  flagField,
  nameColumn,
  relationField,
  sortField,
  textField,
} from './fields.js'
import {
  isAnyOf,
  isTrue,
  LIST_VIEW_CAPABILITIES,
  listView,
} from './standard-view.js'

/** Delivery runs of the organization, or of one Project. */
export const runViews = defineResourceViews({
  resource: 'projects.runs',
  label: 'Runs',
  fields: [
    textField('Run', 'title', 'Run'),
    choiceField('Run', 'status', 'Status', RUN_STATUSES),
    // Blocked or failed, or with a failed worker or check.
    flagField('Run', 'attention', 'Needs attention'),
    relationField('Run', 'project', 'Project', 'project', { groupable: true }),
    relationField('Run', 'team', 'Team'),
    relationField('Run', 'owner', 'Owner', 'person', { groupable: true }),
    relationField('Agent', 'harness', 'Harness'),
    relationField('Agent', 'model', 'Model'),
    dateField('startedAt', 'Started'),
    dateField('completedAt', 'Completed'),
    dateField('createdAt', 'Created'),
    sortField('Dates', 'updatedAt', 'Updated', 'date'),
  ],
  columns: [
    nameColumn('run', 'Run', 'title', 300),
    column('agent', 'Agent', 128),
    column('status', 'Status', 136, { field: 'status' }),
    column('issue', 'Issue', 88),
    column('project', 'Project', 184, { field: 'project' }),
    column('started', 'Started', 120, { field: 'startedAt' }),
    column('duration', 'Duration', 112, { align: 'right' }),
    column('cost', 'API-price value', 120, { align: 'right' }),
    extraColumn('tokens', 'Tokens', 120, { align: 'right' }),
    extraColumn('owner', 'Owner', 160, { field: 'owner' }),
    extraColumn('tasks', 'Tasks', 96, { align: 'right' }),
    extraColumn('checks', 'Checks', 120),
    extraColumn('pullRequests', 'Pull requests', 144),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
    extraColumn('updated', 'Updated', 128, { field: 'updatedAt' }),
  ],
  sortable: ['createdAt', 'updatedAt', 'title', 'status'],
  // A run keeps its place while it works: only its creation orders it.
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All runs', 'Every run you can see, newest first.'),
    listView('running', 'Running', 'Runs that agents are working on now.', [
      isAnyOf('status', 'planning', 'implementing', 'verifying'),
    ]),
    listView(
      'needs-attention',
      'Runs that need attention',
      'Runs that are blocked or failed, or have a failed worker or check.',
      [isTrue('attention')]
    ),
    listView('completed', 'Completed runs', 'Runs that finished.', [
      isAnyOf('status', 'completed'),
    ]),
    listView('failed', 'Failed runs', 'Runs that ended in a failure.', [
      isAnyOf('status', 'failed'),
    ]),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
