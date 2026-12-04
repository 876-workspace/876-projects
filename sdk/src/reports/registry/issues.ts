import { defineReport } from '../definition.js'
import {
  ALL_SCOPES,
  CHARTABLE,
  EXPORTABLE,
  NO_PERIOD,
  column,
  filter,
  groupable,
  labelFor,
  optionalPeriod,
  requiredPeriod,
  sum,
} from './columns.js'

const DELETED = 'Deleted and archived Issues are never counted'
const issueReport = {
  category: 'issues',
  permission: 'issues.view',
  requires: { modules: ['reports', 'issues'] },
}

const identity = [
  column('id', 'Issue ID', 'id', { defaultVisible: false }),
  column('identifier', 'Issue'),
  column('title', 'Title'),
  column('project', 'Project ID', 'id', { defaultVisible: false }),
  column('project-name', 'Project'),
]
const priority = column('priority', 'Priority', 'enum')
const assignee = column('assignee', 'Assignee', 'id')
const statusCategory = column('status-category', 'Status category', 'enum')
const issueFilters = [
  filter('status-category', 'Status category', 'enum'),
  filter('priority', 'Priority', 'enum'),
  filter('type', 'Type'),
  filter('assignee', 'Assignee', 'id'),
  filter('project', 'Project', 'id'),
]
const openFilters = [
  filter('priority', 'Priority', 'enum'),
  filter('assignee', 'Assignee', 'id'),
  filter('project', 'Project', 'id'),
]

export const issueSummary = defineReport({
  ...issueReport,
  ...optionalPeriod('created-at'),
  key: 'issue-summary',
  name: 'Issue summary',
  description: 'Issue counts by workflow category, type and priority.',
  scopes: ALL_SCOPES,
  grain: 'One row per workflow category, type and priority',
  lifecycle: `Every Issue, or those created in the period when one is given. ${DELETED}.`,
  columns: [
    groupable('status-category', 'Status category', 'enum'),
    groupable('status', 'Status', 'enum'),
    groupable('type', 'Type'),
    groupable('priority', 'Priority', 'enum'),
    groupable('assignee', 'Assignee', 'id'),
    sum('issues', 'Issues'),
  ],
  filters: issueFilters,
  defaultSort: [{ field: 'issues', direction: 'desc' }],
  groupings: ['status-category', 'status', 'type', 'priority', 'assignee'],
  defaultGroup: ['status-category', 'type', 'priority'],
  capabilities: CHARTABLE,
  reconciles: ['issues-created'],
})

export const issueDetails = defineReport({
  ...issueReport,
  ...optionalPeriod('created-at'),
  key: 'issue-details',
  name: 'Issue details',
  description: 'Every Issue with its status, owner and dates.',
  scopes: ALL_SCOPES,
  grain: 'One row per Issue',
  lifecycle: `Every Issue. A period selects by creation date, or by completion date when the status category filter equals completed. ${DELETED}.`,
  columns: [
    ...identity,
    column('status', 'Status', 'enum'),
    statusCategory,
    column('type', 'Type'),
    priority,
    assignee,
    column('goal', 'Goal ID', 'id', { defaultVisible: false }),
    sum('estimate', 'Estimate points'),
    column('due-date', 'Due', 'date'),
    column('created-at', 'Created', 'date'),
    column('started-at', 'Started', 'date'),
    column('completed-at', 'Completed', 'date'),
  ],
  filters: issueFilters,
  defaultSort: [{ field: 'created-at', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: ['issues-created', 'issues-completed'],
})

export const issueAging = defineReport({
  ...issueReport,
  ...NO_PERIOD,
  key: 'issue-aging',
  name: 'Issue aging',
  description: 'How long open Issues have been waiting.',
  scopes: ALL_SCOPES,
  grain: 'One row per age bucket',
  lifecycle: `Open Issues (Backlog, Unstarted or Started), aged from creation. ${DELETED}.`,
  columns: [
    column('bucket', 'Age', 'enum', { sortable: false }),
    column('bucket-order', 'Order', 'number', { defaultVisible: false }),
    sum('issues', 'Open Issues'),
  ],
  filters: [],
  defaultSort: [{ field: 'bucket-order', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: ['issues-open'],
})

export const blockedIssues = defineReport({
  ...issueReport,
  ...NO_PERIOD,
  key: 'blocked-issues',
  name: 'Blocked Issues',
  description: 'Open Issues waiting on another open Issue.',
  scopes: ALL_SCOPES,
  grain: 'One row per blocked Issue, with its blockers',
  lifecycle: `Open Issues with an open blocking Issue or predecessor. ${DELETED}.`,
  columns: [
    ...identity,
    statusCategory,
    priority,
    assignee,
    column('blockers', 'Blocked by'),
    column('blocker-count', 'Blockers', 'number'),
  ],
  filters: openFilters,
  defaultSort: [{ field: 'blocker-count', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: ['issues-blocked'],
})

export const overdueIssues = defineReport({
  ...issueReport,
  ...NO_PERIOD,
  key: 'overdue-issues',
  name: 'Overdue Issues',
  description: 'Open Issues past their due date.',
  scopes: ALL_SCOPES,
  grain: 'One row per Issue',
  lifecycle: `Open Issues whose due date has passed. ${DELETED}.`,
  columns: [
    ...identity,
    priority,
    assignee,
    column('due-date', 'Due', 'date'),
    column('days-overdue', 'Days overdue', 'number'),
  ],
  filters: openFilters,
  defaultSort: [{ field: 'due-date', direction: 'asc' }],
  capabilities: EXPORTABLE,
  reconciles: ['issues-overdue'],
})

export const scopeChanges = defineReport({
  ...issueReport,
  ...requiredPeriod('changed-at'),
  key: 'scope-changes',
  name: 'Scope changes',
  description: 'Issues that entered or left a Project or Goal.',
  scopes: ['project', 'goal'],
  grain: 'One row per Issue moved in or out',
  lifecycle: `Recorded moves into and out of the scope, Issues created in it and Issues canceled in it. ${DELETED}.`,
  columns: [
    column('direction', 'Change', 'enum'),
    ...identity,
    column('changed-at', 'Changed', 'date'),
  ],
  filters: [filter('direction', 'Change', 'enum')],
  defaultSort: [{ field: 'changed-at', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: ['scope-added', 'scope-removed'],
})

export const issueCycleTimeReport = defineReport({
  ...issueReport,
  ...requiredPeriod('completed-at'),
  key: 'issue-cycle-time',
  name: 'Issue cycle time',
  description: 'How long each completed Issue took.',
  scopes: ALL_SCOPES,
  grain: 'One row per completed Issue',
  lifecycle: `Issues completed in the period. Cycle time runs from start to completion and is empty for an Issue never started; lead time runs from creation. ${DELETED}.`,
  columns: [
    ...identity,
    assignee,
    column('completed-at', 'Completed', 'date'),
    column('cycle-time-seconds', 'Cycle time (seconds)', 'number'),
    column('lead-time-seconds', 'Lead time (seconds)', 'number'),
  ],
  filters: [
    filter('assignee', 'Assignee', 'id'),
    filter('project', 'Project', 'id'),
  ],
  defaultSort: [{ field: 'completed-at', direction: 'desc' }],
  capabilities: CHARTABLE,
  reconciles: ['issue-cycle-time', 'issue-lead-time'],
})

export const workload = defineReport({
  ...requiredPeriod('started-at'),
  key: 'workload',
  name: 'Workload',
  description: 'Open work, estimates and logged time for each person.',
  category: 'time',
  scopes: ['organization', 'project', 'user'],
  grain: 'One row per person',
  lifecycle: `Open Issues assigned now, and time entries started in the period. ${DELETED}.`,
  permission: 'projects.view',
  requires: { modules: ['reports', 'issues', 'time-tracking'] },
  columns: [
    column('user', 'Person ID', 'id'),
    labelFor('user', 'user-label', 'Person'),
    sum('assigned-open-issues', 'Assigned open Issues'),
    sum('estimate-points', 'Estimate points'),
    column('planned-minutes', 'Planned minutes', 'number'),
    sum('logged-minutes', 'Logged minutes'),
    column('capacity-minutes', 'Capacity minutes', 'number'),
    column('utilisation-percent', 'Utilisation', 'percent'),
  ],
  filters: [filter('user', 'Person', 'id')],
  defaultSort: [{ field: 'user', direction: 'asc' }],
  capabilities: CHARTABLE,
  reconciles: [],
})
