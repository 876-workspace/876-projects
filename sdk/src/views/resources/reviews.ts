import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  flagField,
  nameColumn,
  relationField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Changes in how the software behaves, which a person reviews one by one. */
export const reviewViews = defineResourceViews({
  resource: 'projects.reviews',
  label: 'Reviews',
  fields: [
    textField('Change', 'summary', 'Change'),
    // Resolved once a person has reviewed it.
    choiceField('Change', 'status', 'Status', ['open', 'resolved']),
    choiceField('Change', 'category', 'Type', [
      'added',
      'changed',
      'fixed',
      'removed',
    ]),
    choiceField('Change', 'risk', 'Risk', [
      'critical',
      'high',
      'medium',
      'low',
    ]),
    flagField('Change', 'surprised', 'Unexpected'),
    relationField('Change', 'project', 'Project', 'project', {
      groupable: true,
    }),
    relationField('Change', 'reviewer', 'Reviewed by', 'person'),
    dateField('createdAt', 'Changed'),
    dateField('reviewedAt', 'Reviewed'),
  ],
  columns: [
    nameColumn('summary', 'Change', 'summary', 400),
    extraColumn('status', 'Status', 120, { field: 'status' }),
    column('category', 'Type', 112, { field: 'category' }),
    column('risk', 'Risk', 112, { field: 'risk' }),
    column('module', 'Module', 176),
    column('project', 'Project', 160, { field: 'project' }),
    column('issue', 'Issue', 112),
    column('created', 'Changed', 128, { field: 'createdAt' }),
    extraColumn('reviewer', 'Reviewed by', 160, { field: 'reviewer' }),
    extraColumn('reviewed', 'Reviewed', 128, { field: 'reviewedAt' }),
  ],
  sortable: ['createdAt', 'reviewedAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('open', 'Open reviews', 'Changes nobody has reviewed yet.', [
      isAnyOf('status', 'open'),
    ]),
    listView('resolved', 'Resolved reviews', 'Changes a person reviewed.', [
      isAnyOf('status', 'resolved'),
    ]),
    listView('all', 'All reviews', 'Every change, newest first.', undefined, {
      columns: [
        'summary',
        'status',
        'category',
        'risk',
        'module',
        'project',
        'issue',
        'created',
      ],
    }),
  ],
  defaultView: 'open',
  capabilities: LIST_VIEW_CAPABILITIES,
})
