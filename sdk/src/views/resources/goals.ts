import { defineResourceViews } from '../registry.js'
import type { ResourceViewField, ViewRecordKind } from '../schemas.js'
import { LIST_VIEW_CAPABILITIES, standardView } from './standard-view.js'

const relation = (
  id: string,
  label: string,
  record?: ViewRecordKind
): ResourceViewField => ({
  id,
  label,
  type: 'relation',
  filterable: true,
  groupable: true,
  group: 'Goal',
  ...(record ? { record } : {}),
})

const statusView = (
  id: string,
  label: string,
  status: string,
  description: string
) =>
  standardView({
    id,
    label,
    headingLabel: label,
    description,
    conditions: [{ field: 'status', operator: 'is-any-of', value: [status] }],
  })

export const goalViews = defineResourceViews({
  resource: 'projects.goals',
  label: 'Goals',
  fields: [
    {
      id: 'name',
      label: 'Name',
      type: 'text',
      filterable: true,
      group: 'Goal',
    },
    {
      id: 'status',
      label: 'Status',
      type: 'enum',
      options: [
        { value: 'open', label: 'Open' },
        { value: 'completed', label: 'Completed' },
        { value: 'canceled', label: 'Canceled' },
      ],
      filterable: true,
      groupable: true,
      group: 'Goal',
    },
    relation('project', 'Project', 'project'),
    relation('team', 'Team'),
    relation('owner', 'Owner', 'person'),
    {
      id: 'targetDate',
      label: 'Target date',
      type: 'date',
      filterable: true,
      group: 'Dates',
    },
    {
      id: 'createdAt',
      label: 'Created',
      type: 'date',
      filterable: true,
      group: 'Dates',
    },
  ],
  columns: [
    {
      id: 'goal',
      label: 'Goal',
      field: 'name',
      defaultVisible: true,
      hideable: false,
      width: 280,
    },
    {
      id: 'project',
      label: 'Project',
      field: 'project',
      defaultVisible: true,
      width: 184,
    },
    {
      id: 'status',
      label: 'Status',
      field: 'status',
      defaultVisible: false,
      width: 136,
    },
    {
      id: 'owner',
      label: 'Owner',
      field: 'owner',
      defaultVisible: true,
      width: 176,
    },
    {
      id: 'team',
      label: 'Team',
      field: 'team',
      defaultVisible: true,
      width: 160,
    },
    {
      id: 'targetDate',
      label: 'Target date',
      field: 'targetDate',
      defaultVisible: true,
      width: 136,
    },
    { id: 'progress', label: 'Progress', defaultVisible: true, width: 160 },
  ],
  sortable: ['createdAt', 'name', 'targetDate'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    statusView('active', 'Active goals', 'open', 'Goals that are still open.'),
    statusView(
      'completed',
      'Completed goals',
      'completed',
      'Goals that are done.'
    ),
    statusView(
      'canceled',
      'Canceled goals',
      'canceled',
      'Goals that were canceled.'
    ),
    standardView({
      id: 'all',
      label: 'All goals',
      headingLabel: 'All goals',
      description: 'Every goal you can see.',
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
