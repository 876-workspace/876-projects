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
} from './fields.js'
import {
  isAnyOf,
  isTrue,
  LIST_VIEW_CAPABILITIES,
  listView,
} from './standard-view.js'

/**
 * Status updates of Projects and Initiatives. Drafts are in the list only for
 * people who may edit Projects.
 */
export const updateViews = defineResourceViews({
  resource: 'projects.updates',
  label: 'Project updates',
  fields: [
    choiceField('Update', 'status', 'Status', ['published', 'draft']),
    choiceField('Update', 'health', 'Health', [
      'on-track',
      'at-risk',
      'off-track',
    ]),
    choiceField('Update', 'about', 'About', ['project', 'initiative']),
    flagField('Update', 'followed', 'Followed'),
    relationField('Update', 'project', 'Project', 'project'),
    relationField('Update', 'team', 'Team'),
    relationField('Update', 'author', 'Author', 'person', { groupable: true }),
    dateField('publishedAt', 'Published'),
    sortField('Update', 'createdAt', 'Created', 'date'),
  ],
  columns: [
    nameColumn('subject', 'Project or initiative', undefined, 240),
    column('excerpt', 'Update', 400),
    column('health', 'Health', 128, { field: 'health' }),
    extraColumn('status', 'Status', 120, { field: 'status' }),
    column('author', 'Author', 160, { field: 'author' }),
    column('publishedAt', 'Published', 128, { field: 'publishedAt' }),
  ],
  sortable: ['createdAt', 'publishedAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All updates', 'Every update you can see.', undefined, {
      columns: [
        'subject',
        'excerpt',
        'health',
        'status',
        'author',
        'publishedAt',
      ],
    }),
    listView('following', 'Following', 'Updates from work you follow.', [
      isAnyOf('status', 'published'),
      isTrue('followed'),
    ]),
    listView('published', 'Published updates', 'Updates people can read.', [
      isAnyOf('status', 'published'),
    ]),
    listView('drafts', 'Draft updates', 'Updates waiting to be published.', [
      isAnyOf('status', 'draft'),
    ]),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
