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
  description: 'How many agent sessions are live right now.',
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
  inclusion: `Running Executions with a live session. ${USER_SCOPE}`,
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
  inclusion: `Executions that finished in the period with status failed or killed, or interrupted by a fault such as a lost process. A canceled Execution, one interrupted by a person and one out of quota are not failures. ${USER_SCOPE}`,
})
