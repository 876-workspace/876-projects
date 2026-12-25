import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  nameColumn,
  relationField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

const grouped = { groupable: true }

export const goalViews = defineResourceViews({
  resource: 'projects.goals',
  label: 'Goals',
  fields: [
    textField('Goal', 'name', 'Name'),
    choiceField('Goal', 'status', 'Status', ['open', 'completed', 'canceled']),
    relationField('Goal', 'project', 'Project', 'project', grouped),
    relationField('Goal', 'team', 'Team', undefined, grouped),
    relationField('Goal', 'owner', 'Owner', 'person', grouped),
    dateField('targetDate', 'Target date'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('goal', 'Goal', 'name'),
    column('project', 'Project', 184, { field: 'project' }),
    extraColumn('status', 'Status', 136, { field: 'status' }),
    column('owner', 'Owner', 176, { field: 'owner' }),
    column('team', 'Team', 160, { field: 'team' }),
    column('targetDate', 'Target date', 136, { field: 'targetDate' }),
    column('progress', 'Progress', 160),
  ],
  sortable: ['createdAt', 'name', 'targetDate'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active goals', 'Goals that are still open.', [
      isAnyOf('status', 'open'),
    ]),
    listView('completed', 'Completed goals', 'Goals that are done.', [
      isAnyOf('status', 'completed'),
    ]),
    listView('canceled', 'Canceled goals', 'Goals that were canceled.', [
      isAnyOf('status', 'canceled'),
    ]),
    listView('all', 'All goals', 'Every goal you can see.', undefined, {
      columns: [
        'goal',
        'project',
        'status',
        'owner',
        'team',
        'targetDate',
        'progress',
      ],
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
