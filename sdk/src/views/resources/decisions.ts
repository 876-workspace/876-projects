import { DECISION_CATEGORIES } from '../../delivery-enums.js'
import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  extraColumn,
  nameColumn,
  relationField,
  sortField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Decision statuses as people read them. */
export const DECISION_STATUS_LABELS = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  rejected: 'Rejected',
  superseded: 'Superseded',
} as const

/** The decisions of one Project. */
export const decisionViews = defineResourceViews({
  resource: 'projects.decisions',
  label: 'Decisions',
  fields: [
    textField('Decision', 'title', 'Title'),
    choiceField('Decision', 'status', 'Status', DECISION_STATUS_LABELS),
    choiceField('Decision', 'category', 'Category', DECISION_CATEGORIES),
    relationField('Decision', 'plan', 'Plan', undefined, { groupable: true }),
    dateField('decidedAt', 'Decided'),
    dateField('createdAt', 'Created'),
    sortField('Decision', 'number', 'Number'),
  ],
  columns: [
    nameColumn('decision', 'Decision', 'title', 360),
    extraColumn('status', 'Status', 128, { field: 'status' }),
    column('category', 'Category', 144, { field: 'category' }),
    column('scope', 'Made in', 200, { field: 'plan' }),
    column('author', 'Proposed by', 176),
    column('decided', 'Decided', 128, { field: 'decidedAt' }),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
  ],
  sortable: ['createdAt', 'decidedAt', 'number', 'title'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView(
      'accepted',
      'Accepted decisions',
      'Decisions the work follows now.',
      [isAnyOf('status', 'accepted')]
    ),
    listView('open', 'Open decisions', 'Decisions that wait for a review.', [
      isAnyOf('status', 'proposed'),
    ]),
    listView(
      'superseded',
      'Superseded decisions',
      'Decisions that a newer decision replaced.',
      [isAnyOf('status', 'superseded')]
    ),
    listView(
      'all',
      'All decisions',
      'Every decision, rejected ones included.',
      undefined,
      {
        columns: [
          'decision',
          'status',
          'category',
          'scope',
          'author',
          'decided',
        ],
      }
    ),
  ],
  defaultView: 'accepted',
  capabilities: LIST_VIEW_CAPABILITIES,
})
