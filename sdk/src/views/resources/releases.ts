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

/** The releases of one Project. */
export const releaseViews = defineResourceViews({
  resource: 'projects.releases',
  label: 'Releases',
  fields: [
    textField('Release', 'version', 'Version'),
    choiceField('Release', 'status', 'Status', [
      'draft',
      'candidate',
      'released',
      'withdrawn',
    ]),
    choiceField('Release', 'channel', 'Channel', ['stable', 'beta', 'alpha']),
    relationField('Release', 'unit', 'Unit', undefined, { groupable: true }),
    dateField('releaseDate', 'Planned date'),
    dateField('releasedAt', 'Released'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('version', 'Version', 'version', 240),
    column('status', 'Status', 136, { field: 'status' }),
    column('unit', 'Unit', 184, { field: 'unit' }),
    column('channel', 'Channel', 112, { field: 'channel' }),
    extraColumn('releaseDate', 'Planned date', 136, { field: 'releaseDate' }),
    column('released', 'Released', 128, { field: 'releasedAt' }),
    column('production', 'In production', 144),
    column('changes', 'Changes', 104, { align: 'right' }),
    extraColumn('created', 'Created', 128, { field: 'createdAt' }),
  ],
  sortable: ['createdAt', 'releasedAt', 'releaseDate'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All releases', 'Every release of this project.'),
    listView(
      'planned',
      'Planned releases',
      'Drafts and candidates that are not out yet.',
      [isAnyOf('status', 'draft', 'candidate')]
    ),
    listView('released', 'Released', 'Releases people can use.', [
      isAnyOf('status', 'released'),
    ]),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
