import { defineMetric } from '../definition.js'

const REQUIRES = { modules: ['delivery'] }
const SCOPES = ['organization', 'project', 'user'] as const
const USER_SCOPE =
  'A user scope means the Executions of Runs that user created.'

export const executionsRunning = defineMetric({
  owner: 'projects',
  category: 'executions',
  key: 'executions-running',
  name: 'Running agent sessions',
  description: 'How many agent sessions are queued or working right now.',
  scopes: [...SCOPES],
  unit: 'count',
  temporal: 'snapshot',
  dateField: null,
  currencyMode: 'none',
  dimensions: [{ key: 'status', label: 'Status' }],
  granularities: [],
  defaultPeriod: null,
  comparison: false,
  direction: 'neutral',
  permission: 'delivery.view',
  requires: REQUIRES,
  inclusion: `Executions with status queued or running. ${USER_SCOPE}`,
})

export const executionsFailed = defineMetric({
  owner: 'projects',
  category: 'executions',
  key: 'executions-failed',
  name: 'Failed agent sessions',
  description: 'How many agent sessions ended badly in the period.',
  scopes: [...SCOPES],
  unit: 'count',
  temporal: 'flow',
  dateField: 'finished-at',
  currencyMode: 'none',
  dimensions: [{ key: 'status', label: 'Status' }],
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  direction: 'down-is-good',
  permission: 'delivery.view',
  requires: REQUIRES,
  inclusion: `Executions that finished in the period with status failed, killed, interrupted or quota-exhausted. A canceled Execution is not a failure. ${USER_SCOPE}`,
})
