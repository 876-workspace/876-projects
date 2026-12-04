import { defineMetric, type MetricDefinition } from '../definition.js'

const REQUIRES = { modules: ['delivery'] }
const SCOPES = ['organization', 'project', 'user'] as const
const USER_SCOPE =
  'A user scope means the Executions of Runs that user created.'
const FINISHED = 'completed, failed, killed, interrupted or quota-exhausted'

const snapshot: Omit<
  MetricDefinition,
  | 'key'
  | 'name'
  | 'description'
  | 'scopes'
  | 'unit'
  | 'dimensions'
  | 'inclusion'
> = {
  owner: 'projects',
  category: 'fleet',
  temporal: 'snapshot',
  dateField: null,
  currencyMode: 'none',
  granularities: [],
  defaultPeriod: null,
  comparison: false,
  direction: 'neutral',
  permission: 'delivery.view',
  requires: REQUIRES,
}

const flow: Omit<
  MetricDefinition,
  | 'key'
  | 'name'
  | 'description'
  | 'scopes'
  | 'unit'
  | 'dateField'
  | 'dimensions'
  | 'direction'
  | 'inclusion'
> = {
  owner: 'projects',
  category: 'fleet',
  temporal: 'flow',
  currencyMode: 'none',
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  permission: 'delivery.view',
  requires: REQUIRES,
}

export const workersConfirmedRunning = defineMetric({
  ...snapshot,
  key: 'workers-confirmed-running',
  name: 'Confirmed running workers',
  description: 'How many workers the server has confirmed are running now.',
  scopes: [...SCOPES],
  unit: 'count',
  dimensions: [{ key: 'machine', label: 'Machine' }],
  inclusion: `Execution requests the fleet board shows as running: the machine is online and the server has seen the process or a recent heartbeat. A worker the board shows as starting, queued or recovering is not counted. ${USER_SCOPE}`,
})

export const executionsQueued = defineMetric({
  ...snapshot,
  key: 'executions-queued',
  name: 'Queued agent requests',
  description: 'How many worker requests are waiting for room to start.',
  scopes: ['organization'],
  unit: 'count',
  dimensions: [{ key: 'hold-reason', label: 'Hold reason' }],
  inclusion:
    'Execution requests in the requested, queued or blocked state across the fleet board. The breakdown names why each one waits; a request with no recorded reason is shown as None.',
})

export const executionQueueWait = defineMetric({
  ...flow,
  key: 'execution-queue-wait',
  name: 'Queue wait',
  description: 'How long agent sessions waited before they started.',
  scopes: ['organization'],
  unit: 'duration',
  dateField: 'started-at',
  dimensions: [],
  direction: 'down-is-good',
  inclusion:
    'The median of start time minus creation time, in seconds, for Executions that started in the period.',
})

export const executionOutcomes = defineMetric({
  ...flow,
  key: 'execution-outcomes',
  name: 'Agent session outcomes',
  description: 'How many agent sessions ended in the period, by how they ended.',
  scopes: [...SCOPES],
  unit: 'count',
  dateField: 'finished-at',
  dimensions: [{ key: 'status', label: 'Status' }],
  direction: 'neutral',
  inclusion: `Executions that finished in the period. The breakdown by status shows a canceled Execution as its own row; it is never counted as a failure. ${USER_SCOPE}`,
})

export const executionSuccessRate = defineMetric({
  ...flow,
  key: 'execution-success-rate',
  name: 'Agent session success rate',
  description: 'The share of finished agent sessions that completed.',
  scopes: [...SCOPES],
  unit: 'percent',
  dateField: 'finished-at',
  dimensions: [],
  direction: 'up-is-good',
  inclusion: `Completed Executions divided by Executions that ${FINISHED} in the period, in basis points (9000 is 90%), calculated from the totals and never as an average of rates. A canceled Execution is in neither number. ${USER_SCOPE}`,
})

export const executionsPerIssue = defineMetric({
  ...flow,
  key: 'executions-per-issue',
  name: 'Attempts per Issue',
  description: 'How many agent sessions an Issue needed on average.',
  scopes: ['organization', 'project'],
  unit: 'count',
  dateField: 'created-at',
  dimensions: [],
  direction: 'down-is-good',
  inclusion:
    'Executions created in the period divided by the Issues they were assigned to, in hundredths (150 is 1.5 attempts). An Execution counts toward its assigned Issue, or the Run Issue when none is assigned; Issues with no Execution in the period are left out.',
})

export const executionsMissingReport = defineMetric({
  ...flow,
  key: 'executions-missing-report',
  name: 'Agent sessions without a report',
  description: 'Agent sessions that ended without writing their own report.',
  scopes: ['organization', 'project'],
  unit: 'count',
  dateField: 'finished-at',
  dimensions: [],
  direction: 'down-is-good',
  inclusion: `Executions that finished in the period (${FINISHED}) whose only reports were written by 876 because the worker ended without one: reports of kind recovery, or from a daemon or server recovery source.`,
})

export const workerSlotsFree = defineMetric({
  ...snapshot,
  key: 'worker-slots-free',
  name: 'Free worker slots',
  description: 'How many more workers the online machines can start.',
  scopes: ['organization'],
  unit: 'count',
  dimensions: [{ key: 'machine', label: 'Machine' }],
  inclusion:
    'Worker slots not held by a request, summed over online machines whose size is known. An offline machine contributes no slots.',
})

export const quotaRemaining = defineMetric({
  ...snapshot,
  key: 'quota-remaining',
  name: 'Quota remaining',
  description: 'The least quota left on any account window.',
  scopes: ['organization'],
  unit: 'percent',
  dimensions: [{ key: 'account-window', label: 'Account window' }],
  inclusion:
    'For each account window with a reading, 100% minus the used percent, in basis points, and the age of the reading. Readings are never summed or averaged: the value is the lowest remaining of all windows. A window the provider reports as exhausted counts as 0%.',
})
