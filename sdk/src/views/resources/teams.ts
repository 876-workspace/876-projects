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

const WITH_STATUS = ['name', 'key', 'status', 'access', 'parent', 'members']

export const teamViews = defineResourceViews({
  resource: 'projects.teams',
  label: 'Teams',
  fields: [
    textField('Team', 'name', 'Name'),
    textField('Team', 'key', 'Key'),
    choiceField('Team', 'status', 'Status', ['active', 'retired']),
    choiceField('Team', 'access', 'Access', ['open', 'closed', 'private']),
    relationField('Team', 'parent', 'Parent team'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('name', 'Team', 'name'),
    column('key', 'Key', 96, { field: 'key' }),
    extraColumn('status', 'Status', 120, { field: 'status' }),
    column('access', 'Access', 120, { field: 'access' }),
    column('parent', 'Parent team', 176, { field: 'parent' }),
    column('members', 'Members', 104, { align: 'right' }),
    extraColumn('createdAt', 'Created', 128, { field: 'createdAt' }),
  ],
  sortable: ['name', 'key', 'createdAt'],
  defaultSort: [{ field: 'name', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active teams', 'Teams that are in use.', [
      isAnyOf('status', 'active'),
    ]),
    listView('all', 'All teams', 'Every team you can see.', undefined, {
      columns: WITH_STATUS,
    }),
    listView(
      'retired',
      'Retired teams',
      'Teams that are no longer in use.',
      [isAnyOf('status', 'retired')],
      { placement: 'footer' }
    ),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
