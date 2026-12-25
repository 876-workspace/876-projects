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

export const CYCLE_STATUSES = ['active', 'upcoming', 'completed'] as const

export const cycleViews = defineResourceViews({
  resource: 'projects.cycles',
  label: 'Cycles',
  fields: [
    textField('Cycle', 'name', 'Name'),
    // Worked out from the dates and the day the cycle was closed.
    choiceField('Cycle', 'status', 'Status', CYCLE_STATUSES),
    relationField('Cycle', 'project', 'Project', 'project', {
      groupable: true,
    }),
    relationField('Cycle', 'team', 'Team', undefined, { groupable: true }),
    dateField('startsAt', 'Start date'),
    dateField('endsAt', 'End date'),
  ],
  columns: [
    nameColumn('name', 'Cycle', 'name'),
    column('project', 'Project', 184, { field: 'project' }),
    column('team', 'Team', 160, { field: 'team' }),
    extraColumn('status', 'Status', 128, { field: 'status' }),
    column('startsAt', 'Start date', 128, { field: 'startsAt' }),
    column('endsAt', 'End date', 128, { field: 'endsAt' }),
    column('progress', 'Progress', 160),
    extraColumn('estimate', 'Estimate', 120, { align: 'right' }),
    extraColumn('scope', 'Scope change', 136),
  ],
  sortable: ['startsAt', 'endsAt', 'name'],
  defaultSort: [{ field: 'startsAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active cycles', 'Cycles that are running now.', [
      isAnyOf('status', 'active'),
    ]),
    listView('upcoming', 'Upcoming cycles', 'Cycles that have not started.', [
      isAnyOf('status', 'upcoming'),
    ]),
    listView('completed', 'Completed cycles', 'Cycles that have ended.', [
      isAnyOf('status', 'completed'),
    ]),
    listView('all', 'All cycles', 'Every cycle you can see.', undefined, {
      columns: [
        'name',
        'project',
        'team',
        'status',
        'startsAt',
        'endsAt',
        'progress',
      ],
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
