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

/** Kinds as people read them; an Issue's plan is an implementation plan. */
export const PLAN_KIND_LABELS = {
  exploration: 'Exploration',
  project: 'Project',
  'goal-plan': 'Goal',
  implementation: 'Implementation',
} as const

/** The plans of one Project. */
export const planViews = defineResourceViews({
  resource: 'projects.plans',
  label: 'Plans',
  fields: [
    textField('Plan', 'title', 'Title'),
    choiceField('Plan', 'status', 'Status', [
      'active',
      'draft',
      'completed',
      'superseded',
    ]),
    choiceField('Plan', 'kind', 'Kind', PLAN_KIND_LABELS),
    relationField('Plan', 'goal', 'Goal', 'goal'),
    dateField('updatedAt', 'Updated'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('plan', 'Plan', 'title', 360),
    extraColumn('status', 'Status', 128, { field: 'status' }),
    column('kind', 'Kind', 144, { field: 'kind' }),
    column('goal', 'Goal', 184, { field: 'goal' }),
    column('issue', 'Issue', 112),
    extraColumn('revision', 'Revision', 104, { align: 'right' }),
    column('updated', 'Updated', 128, { field: 'updatedAt' }),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
  ],
  sortable: ['updatedAt', 'createdAt', 'title'],
  defaultSort: [{ field: 'updatedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active plans', 'Plans that guide the work now.', [
      isAnyOf('status', 'active'),
    ]),
    listView('draft', 'Draft plans', 'Plans that are still being written.', [
      isAnyOf('status', 'draft'),
    ]),
    listView('completed', 'Completed plans', 'Plans whose work is done.', [
      isAnyOf('status', 'completed'),
    ]),
    listView(
      'superseded',
      'Superseded plans',
      'Plans that a newer plan replaced.',
      [isAnyOf('status', 'superseded')]
    ),
    listView('all', 'All plans', 'Every plan of this project.', undefined, {
      columns: ['plan', 'status', 'kind', 'goal', 'issue', 'updated'],
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
