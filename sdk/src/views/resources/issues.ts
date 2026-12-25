import { ISSUE_PRIORITIES, WORK_KINDS } from '../../types.js'
import { defineResourceViews } from '../registry.js'
import type {
  ResourceViewField,
  ViewCondition,
  ViewRecordKind,
} from '../schemas.js'
import { LIST_VIEW_CAPABILITIES, standardView } from './standard-view.js'

const relation = (
  id: string,
  label: string,
  groupable = true,
  record?: ViewRecordKind
): ResourceViewField => ({
  id,
  label,
  type: 'relation',
  filterable: true,
  groupable,
  group: 'Issue',
  ...(record ? { record } : {}),
})

const date = (id: string, label: string): ResourceViewField => ({
  id,
  label,
  type: 'date',
  filterable: true,
  group: 'Dates',
})

const flag = (id: string, label: string): ResourceViewField => ({
  id,
  label,
  type: 'boolean',
  filterable: true,
  group: 'Progress',
  operators: ['is'],
})

const title = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

/** Open work: the states an Issue can still move through. */
const OPEN_CATEGORIES: ViewCondition = {
  field: 'category',
  operator: 'is-any-of',
  value: ['backlog', 'unstarted', 'started'],
}

const category = (value: string): ViewCondition => ({
  field: 'category',
  operator: 'is-any-of',
  value: [value],
})

export const issueViews = defineResourceViews({
  resource: 'projects.issues',
  label: 'Issues',
  fields: [
    {
      id: 'title',
      label: 'Title',
      type: 'text',
      filterable: true,
      group: 'Issue',
    },
    // Workflow states and types are per organization, so they are references
    // to records, not fixed choices; `/view-fields` returns their values.
    relation('status', 'Status'),
    {
      id: 'category',
      label: 'State category',
      type: 'enum',
      options: ['backlog', 'unstarted', 'started', 'completed', 'canceled'].map(
        (value) => ({ value, label: title(value) })
      ),
      filterable: true,
      groupable: true,
      group: 'Issue',
    },
    {
      id: 'priority',
      label: 'Priority',
      type: 'enum',
      options: ISSUE_PRIORITIES.map((value) => ({
        value,
        label: title(value),
      })),
      filterable: true,
      groupable: true,
      group: 'Issue',
    },
    relation('type', 'Type'),
    {
      id: 'workKind',
      label: 'Work kind',
      type: 'enum',
      options: WORK_KINDS.map((value) => ({ value, label: title(value) })),
      filterable: true,
      groupable: true,
      group: 'Issue',
    },
    relation('assignee', 'Assignee', true, 'person'),
    relation('creator', 'Creator', false, 'person'),
    relation('project', 'Project', true, 'project'),
    relation('team', 'Team'),
    relation('goal', 'Goal', true, 'goal'),
    relation('cycle', 'Cycle', true, 'cycle'),
    relation('release', 'Release', true, 'release'),
    relation('taskList', 'Task list', false, 'task-list'),
    relation('label', 'Label', false),
    relation('parent', 'Parent', false, 'issue'),
    {
      id: 'estimate',
      label: 'Estimate',
      type: 'number',
      filterable: true,
      group: 'Issue',
    },
    date('dueDate', 'Due date'),
    date('createdAt', 'Created'),
    date('updatedAt', 'Updated'),
    date('completedAt', 'Completed'),
    // Sort only: the manual order people drag Issues into.
    {
      id: 'position',
      label: 'Manual order',
      type: 'number',
      filterable: false,
      group: 'Issue',
    },
    flag('blocked', 'Blocked'),
    flag('archived', 'Archived'),
    flag('hasDevelopmentLink', 'Development link'),
    flag('agentActive', 'Agent active'),
    flag('needsVerification', 'Needs verification'),
  ],
  columns: [
    {
      id: 'identifier',
      label: 'ID',
      defaultVisible: true,
      hideable: false,
      width: 96,
    },
    {
      id: 'title',
      label: 'Title',
      field: 'title',
      defaultVisible: true,
      hideable: false,
      width: 320,
      grow: true,
    },
    {
      id: 'status',
      label: 'Status',
      field: 'status',
      defaultVisible: true,
      width: 128,
    },
    {
      id: 'priority',
      label: 'Priority',
      field: 'priority',
      defaultVisible: true,
      width: 104,
    },
    {
      id: 'assignee',
      label: 'Assignee',
      field: 'assignee',
      defaultVisible: true,
      width: 152,
    },
    {
      id: 'project',
      label: 'Project',
      field: 'project',
      defaultVisible: true,
      width: 160,
    },
    {
      id: 'dueDate',
      label: 'Due date',
      field: 'dueDate',
      defaultVisible: false,
      width: 128,
    },
    {
      id: 'estimate',
      label: 'Estimate',
      field: 'estimate',
      defaultVisible: false,
      width: 104,
    },
    {
      id: 'labels',
      label: 'Labels',
      field: 'label',
      defaultVisible: false,
      width: 208,
    },
    {
      id: 'parent',
      label: 'Parent',
      field: 'parent',
      defaultVisible: false,
      width: 120,
    },
    {
      id: 'subIssueProgress',
      label: 'Sub-issue progress',
      defaultVisible: false,
      width: 160,
    },
    {
      id: 'updated',
      label: 'Updated',
      field: 'updatedAt',
      defaultVisible: true,
      width: 120,
    },
  ],
  sortable: ['updatedAt', 'createdAt', 'priority', 'position', 'completedAt'],
  defaultSort: [{ field: 'updatedAt', direction: 'desc' }],
  layouts: ['table', 'list', 'board'],
  systemViews: [
    standardView({
      id: 'active',
      label: 'Active issues',
      headingLabel: 'Active issues',
      description: 'Issues that are not completed or canceled.',
      conditions: [OPEN_CATEGORIES],
    }),
    standardView({
      id: 'mine',
      label: 'My issues',
      headingLabel: 'My issues',
      description:
        'Issues assigned to you. Completed and canceled issues are left out.',
      conditions: [
        { field: 'assignee', operator: 'has-any', value: 'current-user' },
        OPEN_CATEGORIES,
      ],
    }),
    standardView({
      id: 'created',
      label: 'Created by me',
      headingLabel: 'Created by me',
      description: 'Every issue you created.',
      conditions: [
        { field: 'creator', operator: 'has-any', value: 'current-user' },
      ],
    }),
    standardView({
      id: 'started',
      label: 'In progress issues',
      headingLabel: 'In progress issues',
      description: 'Issues that have been started.',
      conditions: [category('started')],
    }),
    standardView({
      id: 'completed',
      label: 'Completed issues',
      headingLabel: 'Completed issues',
      description: 'Issues that are done.',
      conditions: [category('completed')],
    }),
    standardView({
      id: 'canceled',
      label: 'Canceled issues',
      headingLabel: 'Canceled issues',
      description: 'Issues that were canceled.',
      conditions: [category('canceled')],
    }),
    standardView({
      id: 'all',
      label: 'All issues',
      headingLabel: 'All issues',
      description: 'Every issue you can see.',
    }),
  ],
  defaultView: 'active',
  capabilities: LIST_VIEW_CAPABILITIES,
})
