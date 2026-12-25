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

/** Issues that wait in the triage of the Teams a person may see. */
export const triageViews = defineResourceViews({
  resource: 'projects.triage',
  label: 'Triage',
  fields: [
    textField('Issue', 'title', 'Title'),
    relationField('Issue', 'team', 'Team', undefined, { groupable: true }),
    choiceField('Issue', 'source', 'Came from', {
      integration: 'An integration',
      import: 'An import',
      mcp: 'An agent',
      api: 'The API',
      'non-member': 'Someone outside the team',
    }),
    choiceField('Issue', 'priority', 'Priority', [
      'urgent',
      'high',
      'medium',
      'low',
      'none',
    ]),
    relationField('Issue', 'project', 'Project', 'project'),
    relationField('Issue', 'creator', 'Created by', 'person'),
    dateField('enteredAt', 'Arrived'),
  ],
  columns: [
    nameColumn('issue', 'Issue', 'title', 360),
    column('team', 'Team', 160, { field: 'team' }),
    column('source', 'Came from', 176, { field: 'source' }),
    column('priority', 'Priority', 112, { field: 'priority' }),
    column('arrived', 'Arrived', 128, { field: 'enteredAt' }),
    extraColumn('project', 'Project', 168, { field: 'project' }),
    extraColumn('creator', 'Created by', 160, { field: 'creator' }),
  ],
  sortable: ['enteredAt'],
  // The oldest first, so nothing waits unseen at the end.
  defaultSort: [{ field: 'enteredAt', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All teams', 'New issues of every team you can see.'),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})

/** Ideas people and agents captured to sort later. */
export const captureViews = defineResourceViews({
  resource: 'projects.captures',
  label: 'Inbox',
  fields: [
    textField('Capture', 'title', 'Title'),
    choiceField('Capture', 'status', 'Status', {
      inbox: 'In the inbox',
      promoted: 'Promoted',
      discarded: 'Discarded',
    }),
    relationField('Capture', 'project', 'Project', 'project', {
      groupable: true,
    }),
    relationField('Capture', 'createdBy', 'Captured by', 'person', {
      groupable: true,
    }),
    choiceField('Capture', 'source', 'Came from', {
      web: 'The web app',
      mobile: 'A phone',
      mcp: 'An agent',
    }),
    dateField('createdAt', 'Captured'),
    dateField('updatedAt', 'Updated'),
  ],
  columns: [
    nameColumn('capture', 'Idea', 'title', 360),
    column('status', 'Status', 136, { field: 'status' }),
    column('project', 'Project', 176, { field: 'project' }),
    column('createdBy', 'Captured by', 168, { field: 'createdBy' }),
    column('created', 'Captured', 128, { field: 'createdAt' }),
    extraColumn('source', 'Came from', 136, { field: 'source' }),
    extraColumn('updated', 'Updated', 128, { field: 'updatedAt' }),
  ],
  sortable: ['createdAt', 'updatedAt', 'title'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('inbox', 'Inbox', 'Ideas nobody sorted yet.', [
      isAnyOf('status', 'inbox'),
    ]),
    listView('promoted', 'Promoted ideas', 'Ideas that became work.', [
      isAnyOf('status', 'promoted'),
    ]),
    listView('all', 'All ideas', 'Every idea, discarded ones included.'),
    listView(
      'discarded',
      'Discarded ideas',
      'Ideas someone put aside.',
      [isAnyOf('status', 'discarded')],
      { placement: 'footer' }
    ),
  ],
  defaultView: 'inbox',
  capabilities: LIST_VIEW_CAPABILITIES,
})

/** What a person was told about; nobody sees another person's. */
export const notificationViews = defineResourceViews({
  resource: 'projects.notifications',
  label: 'Notifications',
  fields: [
    textField('Notification', 'title', 'Title'),
    choiceField('Notification', 'status', 'Status', ['unread', 'read']),
    choiceField('Notification', 'kind', 'About', {
      mention: 'Mentions',
      'client-grant-invite': 'Client invitations',
      'code.review-requested': 'Review requests',
      'code.changes-requested': 'Requested changes',
      'code.checks-failed': 'Failed checks',
      'code.merged': 'Merged pull requests',
      'code.integration-disconnected': 'Disconnected integrations',
      update_reminder: 'Update reminders',
      github_sync_conflict: 'GitHub conflicts',
      automation: 'Automations',
      triage: 'Triage',
      daily_review: 'Daily review',
    }),
    dateField('createdAt', 'Received'),
  ],
  columns: [
    nameColumn('notification', 'Notification', 'title', 440),
    column('kind', 'About', 184, { field: 'kind' }),
    column('status', 'Status', 112, { field: 'status' }),
    column('created', 'Received', 128, { field: 'createdAt' }),
  ],
  sortable: ['createdAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('unread', 'Unread', 'What you have not read yet.', [
      isAnyOf('status', 'unread'),
    ]),
    listView('all', 'All notifications', 'Everything you were told about.'),
  ],
  defaultView: 'unread',
  capabilities: LIST_VIEW_CAPABILITIES,
})
