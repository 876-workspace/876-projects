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
  isMine,
  LIST_VIEW_CAPABILITIES,
  listView,
} from './standard-view.js'

export const TIME_STATUS_LABELS = {
  draft: 'Not submitted',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
} as const

/** Time people logged, across the organization or in one Project. */
export const timeEntryViews = defineResourceViews({
  resource: 'projects.time-entries',
  label: 'Time entries',
  fields: [
    textField('Entry', 'note', 'Note'),
    choiceField('Entry', 'status', 'Status', TIME_STATUS_LABELS),
    relationField('Entry', 'person', 'Person', 'person', { groupable: true }),
    relationField('Entry', 'project', 'Project', 'project', {
      groupable: true,
    }),
    flagField('Entry', 'billable', 'Billable'),
    dateField('startedAt', 'Date'),
    sortField('Entry', 'duration', 'Duration'),
  ],
  columns: [
    nameColumn('work', 'Work', undefined, 320),
    column('date', 'Date', 128, { field: 'startedAt' }),
    column('time', 'Time', 152),
    column('duration', 'Duration', 112, { field: 'duration', align: 'right' }),
    column('person', 'Person', 168, { field: 'person' }),
    column('status', 'Status', 136, { field: 'status' }),
    extraColumn('project', 'Project', 168, { field: 'project' }),
    extraColumn('billable', 'Billable', 104, { field: 'billable' }),
    extraColumn('note', 'Note', 240, { field: 'note' }),
  ],
  sortable: ['startedAt', 'duration'],
  defaultSort: [{ field: 'startedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('mine', 'My time', 'Time you logged.', [isMine('person')]),
    listView('all', 'All time', 'Everyone’s time in projects you can see.'),
    listView(
      'not-submitted',
      'Not submitted',
      'Your time that is not on a submitted timesheet yet.',
      [isMine('person'), isAnyOf('status', 'draft')]
    ),
  ],
  defaultView: 'mine',
  capabilities: LIST_VIEW_CAPABILITIES,
})

export const timesheetViews = defineResourceViews({
  resource: 'projects.timesheets',
  label: 'Timesheets',
  fields: [
    choiceField('Timesheet', 'status', 'Status', TIME_STATUS_LABELS),
    relationField('Timesheet', 'person', 'Person', 'person', {
      groupable: true,
    }),
    relationField('Timesheet', 'decidedBy', 'Decided by', 'person'),
    dateField('periodStart', 'Period'),
    dateField('submittedAt', 'Submitted'),
    dateField('decidedAt', 'Decided'),
  ],
  columns: [
    nameColumn('timesheet', 'Person', 'person', 240),
    column('period', 'Period', 200, { field: 'periodStart' }),
    column('hours', 'Hours', 104, { align: 'right' }),
    column('billable', 'Billable', 104, { align: 'right' }),
    column('status', 'Status', 136, { field: 'status' }),
    column('submitted', 'Submitted', 128, { field: 'submittedAt' }),
    extraColumn('decidedBy', 'Decided by', 160, { field: 'decidedBy' }),
    extraColumn('decided', 'Decided', 128, { field: 'decidedAt' }),
    extraColumn('note', 'Note', 240),
  ],
  sortable: ['submittedAt', 'periodStart', 'decidedAt'],
  defaultSort: [{ field: 'submittedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView(
      'waiting',
      'Waiting timesheets',
      'Timesheets that wait for approval.',
      [isAnyOf('status', 'submitted')]
    ),
    listView('approved', 'Approved timesheets', 'Timesheets you can bill on.', [
      isAnyOf('status', 'approved'),
    ]),
    listView(
      'rejected',
      'Rejected timesheets',
      'Timesheets that went back to the person.',
      [isAnyOf('status', 'rejected')]
    ),
    listView(
      'all',
      'All timesheets',
      'Every timesheet, ones not submitted included.'
    ),
  ],
  defaultView: 'waiting',
  capabilities: LIST_VIEW_CAPABILITIES,
})
