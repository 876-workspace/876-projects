import { PROJECT_HEALTHS, PROJECT_STATUSES } from '../../types.js'
import { defineResourceViews } from '../registry.js'
import type { ResourceViewField, ViewRecordKind } from '../schemas.js'
import { LIST_VIEW_CAPABILITIES, standardView } from './standard-view.js'

const title = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ')

const relation = (
  id: string,
  label: string,
  record?: ViewRecordKind
): ResourceViewField => ({
  id,
  label,
  type: 'relation',
  filterable: true,
  group: 'People and teams',
  ...(record ? { record } : {}),
})

const flag = (id: string, label: string): ResourceViewField => ({
  id,
  label,
  type: 'boolean',
  filterable: true,
  group: 'Progress',
  operators: ['is'],
})

const statusView = (status: (typeof PROJECT_STATUSES)[number]) =>
  standardView({
    id: status,
    label: `${title(status)} projects`,
    headingLabel: `${title(status)} projects`,
    description: `Projects whose status is ${status}.`,
    conditions: [{ field: 'status', operator: 'is-any-of', value: [status] }],
  })

export const projectViews = defineResourceViews({
  resource: 'projects.projects',
  label: 'Projects',
  fields: [
    {
      id: 'name',
      label: 'Name',
      type: 'text',
      filterable: true,
      group: 'Project',
    },
    {
      id: 'status',
      label: 'Status',
      type: 'enum',
      options: PROJECT_STATUSES.map((value) => ({
        value,
        label: title(value),
      })),
      filterable: true,
      groupable: true,
      group: 'Project',
    },
    {
      id: 'health',
      label: 'Health',
      type: 'enum',
      options: PROJECT_HEALTHS.map((value) => ({ value, label: title(value) })),
      filterable: true,
      groupable: true,
      group: 'Project',
    },
    relation('lead', 'Lead', 'person'),
    relation('team', 'Team'),
    relation('member', 'Member', 'person'),
    relation('customer', 'Customer', 'customer'),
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
    {
      id: 'updatedWithinDays',
      label: 'Status update within (days)',
      type: 'number',
      filterable: true,
      group: 'Progress',
      operators: ['equals'],
    },
    // Sort only: the manual order people drag Projects into.
    {
      id: 'position',
      label: 'Manual order',
      type: 'number',
      filterable: false,
      group: 'Project',
    },
    flag('overdue', 'Overdue'),
    flag('blocked', 'Blocked'),
    flag('activeRun', 'Active run'),
    flag('failedRun', 'Failed run'),
    flag('verificationPending', 'Verification pending'),
    flag('docsPending', 'Documentation pending'),
  ],
  columns: [
    {
      id: 'name',
      label: 'Project',
      field: 'name',
      defaultVisible: true,
      hideable: false,
      width: 280,
    },
    {
      id: 'health',
      label: 'Health',
      field: 'health',
      defaultVisible: true,
      width: 136,
    },
    {
      id: 'status',
      label: 'Status',
      field: 'status',
      defaultVisible: false,
      width: 136,
    },
    {
      id: 'lead',
      label: 'Lead',
      field: 'lead',
      defaultVisible: true,
      width: 176,
    },
    {
      id: 'teams',
      label: 'Teams',
      field: 'team',
      defaultVisible: false,
      width: 176,
    },
    { id: 'progress', label: 'Progress', defaultVisible: true, width: 160 },
    {
      id: 'targetDate',
      label: 'Target date',
      field: 'targetDate',
      defaultVisible: true,
      width: 136,
    },
    { id: 'activity', label: 'Activity', defaultVisible: false, width: 160 },
  ],
  sortable: ['position', 'name', 'targetDate', 'createdAt'],
  defaultSort: [{ field: 'position', direction: 'asc' }],
  layouts: ['table', 'gallery', 'timeline'],
  systemViews: [
    standardView({
      id: 'active',
      label: 'Active projects',
      headingLabel: 'Active projects',
      description: 'Projects that are planned or active.',
      conditions: [
        {
          field: 'status',
          operator: 'is-any-of',
          value: ['planned', 'active'],
        },
      ],
    }),
    statusView('planned'),
    statusView('paused'),
    statusView('completed'),
    statusView('canceled'),
    standardView({
      id: 'all',
      label: 'All projects',
      headingLabel: 'All projects',
      description: 'Every project you can see.',
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
