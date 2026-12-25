import {
  INITIATIVE_HEALTHS,
  INITIATIVE_PRIORITIES,
  INITIATIVE_STATUSES,
} from '../../initiatives.js'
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
import {
  isAnyOf,
  isMine,
  isTrue,
  LIST_VIEW_CAPABILITIES,
  listView,
} from './standard-view.js'

/** For views that mix statuses, where the badge tells them apart. */
const mixed = {
  columns: [
    'name',
    'status',
    'health',
    'priority',
    'owner',
    'leadTeam',
    'targetDate',
    'progress',
  ],
}

export const initiativeViews = defineResourceViews({
  resource: 'projects.initiatives',
  label: 'Initiatives',
  fields: [
    textField('Initiative', 'name', 'Name'),
    choiceField('Initiative', 'status', 'Status', INITIATIVE_STATUSES),
    choiceField('Initiative', 'health', 'Health', INITIATIVE_HEALTHS),
    choiceField('Initiative', 'priority', 'Priority', INITIATIVE_PRIORITIES),
    relationField('Initiative', 'parent', 'Parent', 'initiative'),
    relationField('Initiative', 'project', 'Project', 'project'),
    relationField('Initiative', 'label', 'Label'),
    relationField('People and teams', 'owner', 'Owner', 'person', {
      groupable: true,
    }),
    relationField('People and teams', 'leadTeam', 'Lead team', undefined, {
      groupable: true,
    }),
    dateField('targetDate', 'Target date'),
    dateField('createdAt', 'Created'),
    dateField('updatedAt', 'Updated'),
    flagField('Initiative', 'archived', 'Archived'),
  ],
  columns: [
    nameColumn('name', 'Initiative', 'name'),
    extraColumn('status', 'Status', 112, { field: 'status' }),
    column('health', 'Health', 112, { field: 'health' }),
    column('priority', 'Priority', 104, { field: 'priority' }),
    column('owner', 'Owner', 144, { field: 'owner' }),
    column('leadTeam', 'Lead team', 128, { field: 'leadTeam' }),
    column('targetDate', 'Target date', 128, { field: 'targetDate' }),
    column('progress', 'Progress', 136),
  ],
  sortable: ['createdAt', 'name', 'targetDate', 'updatedAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    listView('active', 'Active initiatives', 'Initiatives under way.', [
      isAnyOf('status', 'active'),
    ]),
    listView(
      'at-risk',
      'At risk',
      'Initiatives whose health is at risk.',
      [isAnyOf('health', 'at-risk')],
      mixed
    ),
    listView(
      'off-track',
      'Off track',
      'Initiatives that are off track.',
      [isAnyOf('health', 'off-track')],
      mixed
    ),
    listView(
      'mine',
      'Owned by me',
      'Initiatives you own.',
      [isMine('owner')],
      mixed
    ),
    listView(
      'proposed',
      'Proposed initiatives',
      'Initiatives not yet planned.',
      [isAnyOf('status', 'proposed')]
    ),
    listView('planned', 'Planned initiatives', 'Initiatives not yet started.', [
      isAnyOf('status', 'planned'),
    ]),
    listView(
      'completed',
      'Completed initiatives',
      'Initiatives that are done.',
      [isAnyOf('status', 'completed')]
    ),
    listView(
      'canceled',
      'Canceled initiatives',
      'Initiatives that were canceled.',
      [isAnyOf('status', 'canceled')]
    ),
    listView(
      'all',
      'All initiatives',
      'Every initiative that is not archived.',
      undefined,
      mixed
    ),
    listView(
      'archived',
      'Archived initiatives',
      'Initiatives that were archived.',
      [isTrue('archived')],
      { ...mixed, placement: 'footer' }
    ),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
