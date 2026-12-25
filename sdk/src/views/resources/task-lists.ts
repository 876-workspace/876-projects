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

const WITH_STATUS = [
  'name',
  'status',
  'goal',
  'owner',
  'targetDate',
  'progress',
]

/** The task lists of one Project. */
export const taskListViews = defineResourceViews({
  resource: 'projects.task-lists',
  label: 'Task lists',
  fields: [
    textField('Task list', 'name', 'Name'),
    // Completed once it has Issues and none of them is still to do.
    choiceField('Task list', 'status', 'Status', ['open', 'completed']),
    relationField('Task list', 'goal', 'Goal', 'goal', { groupable: true }),
    relationField('Task list', 'owner', 'Owner', 'person', {
      groupable: true,
    }),
    dateField('targetDate', 'Target date'),
    dateField('createdAt', 'Created'),
    sortField('Task list', 'position', 'Manual order'),
    flagField('Task list', 'archived', 'Archived'),
  ],
  columns: [
    nameColumn('name', 'Task list', 'name'),
    extraColumn('status', 'Status', 128, { field: 'status' }),
    column('goal', 'Goal', 184, { field: 'goal' }),
    column('owner', 'Owner', 176, { field: 'owner' }),
    column('targetDate', 'Target date', 136, { field: 'targetDate' }),
    column('progress', 'Progress', 160),
  ],
  sortable: ['position', 'name', 'targetDate', 'createdAt'],
  defaultSort: [{ field: 'position', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView('open', 'Open task lists', 'Task lists with work left to do.', [
      isAnyOf('status', 'open'),
    ]),
    listView(
      'completed',
      'Completed task lists',
      'Task lists whose Issues are all done.',
      [isAnyOf('status', 'completed')]
    ),
    listView(
      'all',
      'All task lists',
      'Every task list that is not archived.',
      undefined,
      { columns: WITH_STATUS }
    ),
    listView(
      'archived',
      'Archived task lists',
      'Task lists that were archived.',
      [isTrue('archived')],
      { columns: WITH_STATUS, placement: 'footer' }
    ),
  ],
  defaultView: 'open',
  capabilities: LIST_VIEW_CAPABILITIES,
})
