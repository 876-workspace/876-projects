import {
  INITIATIVE_HEALTHS,
  INITIATIVE_PRIORITIES,
  INITIATIVE_STATUSES,
} from '../../initiatives.js'
import { defineResourceViews } from '../registry.js'
import type {
  ResourceViewField,
  ViewCondition,
  ViewRecordKind,
} from '../schemas.js'
import { LIST_VIEW_CAPABILITIES, standardView } from './standard-view.js'

const title = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1).replaceAll('-', ' ')

const choice = (
  id: string,
  label: string,
  values: readonly string[]
): ResourceViewField => ({
  id,
  label,
  type: 'enum',
  options: values.map((value) => ({ value, label: title(value) })),
  filterable: true,
  groupable: true,
  group: 'Initiative',
})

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

const view = (
  id: string,
  label: string,
  description: string,
  condition: ViewCondition
) =>
  standardView({
    id,
    label,
    headingLabel: label,
    description,
    conditions: [condition],
  })

export const initiativeViews = defineResourceViews({
  resource: 'projects.initiatives',
  label: 'Initiatives',
  fields: [
    {
      id: 'name',
      label: 'Name',
      type: 'text',
      filterable: true,
      group: 'Initiative',
    },
    choice('status', 'Status', INITIATIVE_STATUSES),
    choice('health', 'Health', INITIATIVE_HEALTHS),
    choice('priority', 'Priority', INITIATIVE_PRIORITIES),
    relation('owner', 'Owner', 'person'),
    relation('leadTeam', 'Lead team'),
    relation('label', 'Label'),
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
      id: 'updatedAt',
      label: 'Updated',
      type: 'date',
      filterable: true,
      group: 'Dates',
    },
  ],
  columns: [
    {
      id: 'name',
      label: 'Initiative',
      field: 'name',
      defaultVisible: true,
      hideable: false,
      width: 280,
    },
    {
      id: 'status',
      label: 'Status',
      field: 'status',
      defaultVisible: false,
      width: 136,
    },
    {
      id: 'health',
      label: 'Health',
      field: 'health',
      defaultVisible: true,
      width: 136,
    },
    {
      id: 'priority',
      label: 'Priority',
      field: 'priority',
      defaultVisible: true,
      width: 120,
    },
    {
      id: 'owner',
      label: 'Owner',
      field: 'owner',
      defaultVisible: true,
      width: 176,
    },
    {
      id: 'leadTeam',
      label: 'Lead team',
      field: 'leadTeam',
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
  sortable: ['createdAt', 'name', 'targetDate', 'updatedAt'],
  defaultSort: [{ field: 'createdAt', direction: 'desc' }],
  layouts: ['table'],
  systemViews: [
    view('active', 'Active initiatives', 'Initiatives under way.', {
      field: 'status',
      operator: 'is-any-of',
      value: ['active'],
    }),
    view('at-risk', 'At risk', 'Initiatives whose health is at risk.', {
      field: 'health',
      operator: 'is-any-of',
      value: ['at-risk'],
    }),
    view('off-track', 'Off track', 'Initiatives that are off track.', {
      field: 'health',
      operator: 'is-any-of',
      value: ['off-track'],
    }),
    view('mine', 'Owned by me', 'Initiatives you own.', {
      field: 'owner',
      operator: 'has-any',
      value: 'current-user',
    }),
    view('proposed', 'Proposed initiatives', 'Initiatives not yet planned.', {
      field: 'status',
      operator: 'is-any-of',
      value: ['proposed'],
    }),
    view('planned', 'Planned initiatives', 'Initiatives not yet started.', {
      field: 'status',
      operator: 'is-any-of',
      value: ['planned'],
    }),
    view('completed', 'Completed initiatives', 'Initiatives that are done.', {
      field: 'status',
      operator: 'is-any-of',
      value: ['completed'],
    }),
    view(
      'canceled',
      'Canceled initiatives',
      'Initiatives that were canceled.',
      {
        field: 'status',
        operator: 'is-any-of',
        value: ['canceled'],
      }
    ),
    standardView({
      id: 'all',
      label: 'All initiatives',
      headingLabel: 'All initiatives',
      description: 'Every initiative you can see.',
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
