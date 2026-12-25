import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  nameColumn,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Verification statuses as people read them. */
export const VERIFICATION_STATUS_LABELS = {
  pending: 'Waiting',
  passed: 'Passed',
  failed: 'Failed',
  waived: 'Waived',
  skipped: 'Not applicable',
} as const

/** The acceptance criteria and checks of one Project, in one list. */
export const verificationViews = defineResourceViews({
  resource: 'projects.verification',
  label: 'Verification',
  fields: [
    textField('Verification', 'title', 'Criterion or check'),
    choiceField('Verification', 'status', 'Status', VERIFICATION_STATUS_LABELS),
    choiceField('Verification', 'kind', 'Kind', {
      criterion: 'Acceptance criterion',
      check: 'Check',
    }),
    dateField('updatedAt', 'Updated'),
  ],
  columns: [
    nameColumn('title', 'Criterion or check', 'title', 400),
    extraColumn('status', 'Status', 136, { field: 'status' }),
    column('kind', 'Kind', 176, { field: 'kind' }),
    column('issue', 'Issue', 200),
    column('run', 'Run', 200),
    column('updated', 'Updated', 128, { field: 'updatedAt' }),
  ],
  sortable: ['updatedAt'],
  defaultSort: [{ field: 'updatedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('waiting', 'Waiting', 'Criteria and checks with no result yet.', [
      isAnyOf('status', 'pending'),
    ]),
    listView('passed', 'Passed', 'Criteria and checks that hold.', [
      isAnyOf('status', 'passed'),
    ]),
    listView('failed', 'Failed', 'Criteria and checks that do not hold.', [
      isAnyOf('status', 'failed'),
    ]),
    listView(
      'all',
      'All verification',
      'Every criterion and check, waived ones included.',
      undefined,
      { columns: ['title', 'status', 'kind', 'issue', 'run', 'updated'] }
    ),
  ],
  defaultView: 'waiting',
  capabilities: LIST_VIEW_CAPABILITIES,
})
