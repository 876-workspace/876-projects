import { defineResourceViews } from '../registry.js'
import {
  choiceField,
  column,
  dateField,
  flagField,
  nameColumn,
  numberField,
  relationField,
  sortField,
  textField,
} from './fields.js'
import { isAnyOf, LIST_VIEW_CAPABILITIES, listView } from './standard-view.js'

/** Organization members and the invitations that are still open. */
export const userViews = defineResourceViews({
  resource: 'projects.users',
  label: 'Users',
  fields: [
    textField('User', 'name', 'Name'),
    choiceField(
      'User',
      'status',
      'Status',
      { active: 'Active', invited: 'Invited', deactivated: 'Deactivated' },
      { groupable: false }
    ),
    choiceField(
      'User',
      'role',
      'Organization role',
      {
        owner: 'Owner',
        'super-admin': 'Super admin',
        admin: 'Admin',
        member: 'Member',
        guest: 'Guest',
      },
      { groupable: false }
    ),
    flagField('Projects', 'projectsAccess', 'Projects access'),
    choiceField(
      'Projects',
      'memberType',
      'Type',
      { member: 'Member', guest: 'Guest' },
      { groupable: false }
    ),
    relationField('Projects', 'team', 'Team'),
    sortField('User', 'createdAt', 'Added', 'date'),
  ],
  columns: [
    nameColumn('member', 'Member', 'name'),
    column('position', 'Position', 160),
    column('role', 'Organization role', 160, { field: 'role' }),
    column('status', 'Status', 112, { field: 'status' }),
    column('projectsAccess', 'Projects access', 144, {
      field: 'projectsAccess',
    }),
    column('teams', 'Teams', 220, { field: 'team' }),
    column('projects', 'Project collaborations', 240),
    column('manage', 'Manage', 280),
  ],
  sortable: ['name', 'createdAt'],
  defaultSort: [{ field: 'name', direction: 'asc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active users', 'People with access now.', [
      isAnyOf('status', 'active'),
    ]),
    listView('invited', 'Invited users', 'Invitations not yet accepted.', [
      isAnyOf('status', 'invited'),
    ]),
    listView(
      'deactivated',
      'Deactivated users',
      'People whose access is turned off.',
      [isAnyOf('status', 'deactivated')]
    ),
    listView('all', 'All users', 'Everyone, and every open invitation.'),
  ],
  defaultView: 'active',
  capabilities: { ...LIST_VIEW_CAPABILITIES, grouping: false },
})

/** What one webhook endpoint was sent. */
export const webhookDeliveryViews = defineResourceViews({
  resource: 'projects.webhook-deliveries',
  label: 'Deliveries',
  fields: [
    textField('Delivery', 'event', 'Event type'),
    choiceField('Delivery', 'status', 'Status', {
      pending: 'Pending',
      succeeded: 'Succeeded',
      failed: 'Failed',
    }),
    numberField('Delivery', 'attempt', 'Attempt'),
    dateField('createdAt', 'Created'),
  ],
  columns: [
    nameColumn('event', 'Event type', 'event'),
    column('status', 'Status', 128, { field: 'status' }),
    column('response', 'Response', 112, { align: 'right' }),
    column('attempt', 'Attempt', 96, { field: 'attempt', align: 'right' }),
    column('nextAttempt', 'Next attempt', 176),
    column('created', 'Created', 176, { field: 'createdAt' }),
  ],
  sortable: ['createdAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All deliveries', 'Every delivery to this endpoint.'),
    listView('failed', 'Failed deliveries', 'Deliveries that did not arrive.', [
      isAnyOf('status', 'failed'),
    ]),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})

/** When one automation rule ran. */
export const automationRunViews = defineResourceViews({
  resource: 'projects.automation-runs',
  label: 'Runs',
  fields: [
    textField('Run', 'errorCode', 'Error'),
    choiceField('Run', 'status', 'Status', {
      succeeded: 'Succeeded',
      failed: 'Failed',
      skipped: 'Skipped',
      SHADOW_ONLY: 'Shadow only',
    }),
    numberField('Run', 'attempt', 'Attempt'),
    dateField('startedAt', 'Started'),
  ],
  columns: [
    nameColumn('started', 'Started', 'startedAt', 200),
    column('status', 'Status', 128, { field: 'status' }),
    column('error', 'Error', 220, { field: 'errorCode' }),
    column('attempt', 'Attempt', 96, { field: 'attempt', align: 'right' }),
    column('finished', 'Finished', 176),
  ],
  sortable: ['startedAt'],
  defaultSort: [{ field: 'startedAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('all', 'All runs', 'Every run of this rule.'),
    listView('failed', 'Failed runs', 'Runs that ended in an error.', [
      isAnyOf('status', 'failed'),
    ]),
  ],
  defaultView: 'all',
  capabilities: LIST_VIEW_CAPABILITIES,
})
