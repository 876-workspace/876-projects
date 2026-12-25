import { EXECUTION_ROLES, REPORT_RESULTS } from '../../delivery-enums.js'
import {
  EXECUTION_REPORT_KINDS,
  EXECUTION_REPORT_STATUSES,
} from '../../delivery-provenance-types.js'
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

const WITH_STATUS = [
  'report',
  'issue',
  'project',
  'status',
  'result',
  'kind',
  'agent',
  'submitted',
]

/** The reports agents hand in at the end of a run. */
export const executionReportViews = defineResourceViews({
  resource: 'projects.execution-reports',
  label: 'Execution reports',
  fields: [
    textField('Report', 'title', 'Title'),
    choiceField('Report', 'status', 'Status', EXECUTION_REPORT_STATUSES),
    choiceField('Report', 'result', 'Result', REPORT_RESULTS),
    choiceField('Report', 'kind', 'Kind', EXECUTION_REPORT_KINDS),
    relationField('Report', 'project', 'Project', 'project'),
    relationField('Agent', 'model', 'Model'),
    relationField('Agent', 'harness', 'Harness'),
    relationField('Agent', 'provider', 'Provider'),
    relationField('Agent', 'route', 'Route'),
    choiceField('Agent', 'role', 'Role', EXECUTION_ROLES),
    dateField('submittedAt', 'Submitted'),
  ],
  columns: [
    nameColumn('report', 'Report', 'title', 360),
    column('issue', 'Issue', 112),
    column('project', 'Project', 112, { field: 'project' }),
    extraColumn('status', 'Status', 120, { field: 'status' }),
    column('result', 'Result', 120, { field: 'result' }),
    column('kind', 'Kind', 144, { field: 'kind' }),
    column('agent', 'Agent', 240, { field: 'model' }),
    extraColumn('role', 'Role', 128, { field: 'role' }),
    column('submitted', 'Submitted', 128, { field: 'submittedAt' }),
  ],
  sortable: ['submittedAt', 'title'],
  defaultSort: [{ field: 'submittedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All reports', 'Every report, newest first.', undefined, {
      columns: WITH_STATUS,
    }),
    listView('final', 'Final reports', 'Reports of finished work.', [
      isAnyOf('status', 'final'),
    ]),
    listView(
      'partial',
      'Partial reports',
      'Reports of work that was interrupted or is not finished.',
      [isAnyOf('status', 'partial')]
    ),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
