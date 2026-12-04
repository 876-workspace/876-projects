import { defineMetric, type MetricDefinition } from '../definition.js'

const ALL_SCOPES = ['organization', 'project', 'goal', 'team', 'user'] as const
const ASSIGNABLE_SCOPES = ['organization', 'project', 'goal', 'team'] as const
const REQUIRES = { modules: ['issues'] }

const OPEN =
  'Open means the Issue is in a Backlog, Unstarted or Started workflow category'
const DELETED = 'deleted and archived Issues are never counted'

const snapshot: Omit<
  MetricDefinition,
  | 'key'
  | 'name'
  | 'description'
  | 'scopes'
  | 'dimensions'
  | 'direction'
  | 'inclusion'
> = {
  owner: 'projects',
  category: 'issues',
  unit: 'count',
  temporal: 'snapshot',
  dateField: null,
  currencyMode: 'none',
  granularities: [],
  defaultPeriod: null,
  comparison: false,
  permission: 'issues.view',
  requires: REQUIRES,
}

const flow: Omit<
  MetricDefinition,
  | 'key'
  | 'name'
  | 'description'
  | 'scopes'
  | 'dateField'
  | 'direction'
  | 'inclusion'
> = {
  owner: 'projects',
  category: 'issues',
  unit: 'count',
  temporal: 'flow',
  currencyMode: 'none',
  dimensions: [],
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  permission: 'issues.view',
  requires: REQUIRES,
}

export const issuesOpen = defineMetric({
  ...snapshot,
  key: 'issues-open',
  name: 'Open Issues',
  description: 'How many Issues are still waiting to be finished.',
  scopes: [...ALL_SCOPES],
  dimensions: [
    { key: 'status-category', label: 'Status category' },
    { key: 'priority', label: 'Priority' },
  ],
  direction: 'neutral',
  inclusion: `${OPEN}; ${DELETED}.`,
})

export const issuesInProgress = defineMetric({
  ...snapshot,
  key: 'issues-in-progress',
  name: 'Issues in progress',
  description: 'How many Issues someone has started and not yet finished.',
  scopes: [...ALL_SCOPES],
  dimensions: [],
  direction: 'neutral',
  inclusion: `An Issue is in progress when it is in the Started workflow category; ${DELETED}.`,
})

export const issuesBlocked = defineMetric({
  ...snapshot,
  key: 'issues-blocked',
  name: 'Blocked Issues',
  description: 'How many open Issues are held up by work that is not finished.',
  scopes: [...ALL_SCOPES],
  dimensions: [],
  direction: 'down-is-good',
  inclusion: `${OPEN}, and it is the target of a "blocks" relation whose source Issue is open, or the successor of a dependency whose predecessor Issue is open; ${DELETED}, and a deleted or finished blocker does not block.`,
})

export const issuesOverdue = defineMetric({
  ...snapshot,
  key: 'issues-overdue',
  name: 'Overdue Issues',
  description: 'How many open Issues are past their due date.',
  scopes: [...ALL_SCOPES],
  dimensions: [],
  direction: 'down-is-good',
  inclusion: `${OPEN}, and its due date is before now; Issues without a due date are not counted; ${DELETED}.`,
})

export const issuesDueSoon = defineMetric({
  ...snapshot,
  key: 'issues-due-soon',
  name: 'Issues due soon',
  description: 'How many open Issues are due within the next 7 days.',
  scopes: [...ALL_SCOPES],
  dimensions: [],
  direction: 'neutral',
  inclusion: `${OPEN}, and its due date is from now up to, but not including, 7 days from now; ${DELETED}.`,
})

export const issuesUnassigned = defineMetric({
  ...snapshot,
  key: 'issues-unassigned',
  name: 'Unassigned Issues',
  description: 'How many open Issues have nobody assigned.',
  scopes: [...ASSIGNABLE_SCOPES],
  dimensions: [],
  direction: 'down-is-good',
  inclusion: `${OPEN}, and it has no assignee; ${DELETED}.`,
})

export const issuesUnestimated = defineMetric({
  ...snapshot,
  key: 'issues-unestimated',
  name: 'Unestimated Issues',
  description: 'How many open Issues have no estimate.',
  scopes: [...ALL_SCOPES],
  dimensions: [],
  direction: 'down-is-good',
  inclusion: `${OPEN}, and it has no estimate; ${DELETED}.`,
})

export const issuesCreated = defineMetric({
  ...flow,
  key: 'issues-created',
  name: 'Issues created',
  description: 'How many Issues were created in the period.',
  scopes: [...ALL_SCOPES, 'platform'],
  dateField: 'created-at',
  direction: 'neutral',
  inclusion: `An Issue counts in the period its creation time falls in, whatever its state now; ${DELETED}.`,
})

export const issuesCompleted = defineMetric({
  ...flow,
  key: 'issues-completed',
  name: 'Issues completed',
  description: 'How many Issues were finished in the period.',
  scopes: [...ALL_SCOPES],
  dateField: 'completed-at',
  direction: 'up-is-good',
  inclusion: `An Issue counts when it is now in the Completed workflow category and its completion time falls in the period; an Issue that was reopened is not counted; ${DELETED}.`,
})

const timing: typeof flow = { ...flow, granularities: ['week', 'month'] }
const PERCENTILES = [{ key: 'percentile', label: 'Percentile' }]
const HISTORY =
  'It is calculated from recorded history, so a period that starts before the organization’s first recorded Issue event is unavailable'

export const issueCycleTime = defineMetric({
  ...timing,
  key: 'issue-cycle-time',
  name: 'Cycle time',
  description: 'How long finished Issues took from start to finish.',
  scopes: [...ALL_SCOPES],
  unit: 'duration',
  dateField: 'completed-at',
  dimensions: PERCENTILES,
  direction: 'down-is-good',
  inclusion: `The median of finish time minus start time, in seconds, for Issues now in the Completed workflow category that finished in the period and have both times; the percentile breakdown shows p50 and p85; ${DELETED}. ${HISTORY}.`,
})

export const issueLeadTime = defineMetric({
  ...timing,
  key: 'issue-lead-time',
  name: 'Lead time',
  description: 'How long finished Issues took from creation to finish.',
  scopes: [...ALL_SCOPES],
  unit: 'duration',
  dateField: 'completed-at',
  dimensions: PERCENTILES,
  direction: 'down-is-good',
  inclusion: `The median of finish time minus creation time, in seconds, for Issues now in the Completed workflow category that finished in the period; the percentile breakdown shows p50 and p85; ${DELETED}. ${HISTORY}.`,
})

export const issuesReopened = defineMetric({
  ...timing,
  key: 'issues-reopened',
  name: 'Issues reopened',
  description: 'How many finished or canceled Issues were opened again.',
  scopes: [...ALL_SCOPES],
  dateField: 'reopened-at',
  direction: 'down-is-good',
  inclusion: `Distinct Issues with a reopened event in the period, whatever their state now; ${DELETED}. ${HISTORY}.`,
})

export const issueReopenRate = defineMetric({
  ...timing,
  key: 'issue-reopen-rate',
  name: 'Reopen rate',
  description: 'The share of finished Issues that were reopened.',
  scopes: [...ALL_SCOPES],
  unit: 'percent',
  dateField: 'completed-at',
  direction: 'down-is-good',
  inclusion: `Issues reopened in the period divided by Issues completed in the period, in basis points; unavailable when no Issue was completed; ${DELETED}. ${HISTORY}.`,
})

export const scopeAdded = defineMetric({
  ...timing,
  key: 'scope-added',
  name: 'Scope added',
  description: 'How many Issues entered the scope.',
  scopes: ['project', 'goal'],
  dateField: 'added-at',
  direction: 'neutral',
  inclusion: `Issues created in the Project or Goal in the period, plus Issues moved into it in the period; ${DELETED}. ${HISTORY}.`,
})

export const scopeRemoved = defineMetric({
  ...timing,
  key: 'scope-removed',
  name: 'Scope removed',
  description: 'How many Issues left the scope.',
  scopes: ['project', 'goal'],
  dateField: 'removed-at',
  direction: 'neutral',
  inclusion: `Issues canceled in the Project or Goal in the period, plus Issues moved out of it in the period; ${DELETED}. ${HISTORY}.`,
})

export const timeInStatus = defineMetric({
  ...flow,
  key: 'time-in-status',
  name: 'Time in status',
  description: 'How long finished Issues spent in each kind of status.',
  scopes: ['organization', 'project', 'team'],
  unit: 'duration',
  dateField: 'completed-at',
  granularities: [],
  dimensions: [{ key: 'status-category', label: 'Status category' }],
  direction: 'neutral',
  inclusion: `The average seconds each Issue that finished in the period spent in each workflow category, from consecutive status changes, counting an Issue that never was in a category as zero; ${DELETED}. ${HISTORY}.`,
})
