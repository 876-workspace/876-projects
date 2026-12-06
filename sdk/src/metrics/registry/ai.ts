import { defineMetric } from '../definition.js'

const REQUIRES = { modules: ['delivery'] }
const SCOPES = ['organization', 'project'] as const

export const AI_EXECUTION_DIMENSIONS = [
  { key: 'model', label: 'Model' },
  { key: 'model-family', label: 'Model family' },
  { key: 'model-developer', label: 'Developer' },
  { key: 'harness', label: 'Harness' },
  { key: 'reasoning', label: 'Effort' },
] as const

export const aiExecutions = defineMetric({
  owner: 'projects',
  category: 'executions',
  key: 'ai-executions',
  name: 'AI executions',
  description:
    'How many agent sessions ran in the period, by model, family, developer, harness or effort.',
  scopes: [...SCOPES],
  unit: 'count',
  temporal: 'flow',
  dateField: 'created-at',
  currencyMode: 'none',
  dimensions: [...AI_EXECUTION_DIMENSIONS],
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  direction: 'neutral',
  permission: 'delivery.view',
  requires: REQUIRES,
  inclusion:
    'Executions whose creation time falls in the period, regardless of final status.',
})

export const aiApiEquivalentCost = defineMetric({
  owner: 'projects',
  category: 'executions',
  key: 'ai-api-equivalent-cost',
  name: 'AI API-equivalent cost',
  description:
    'Sum of reported and API-equivalent calculated cost for agent sessions in the period.',
  scopes: [...SCOPES],
  unit: 'money',
  temporal: 'flow',
  dateField: 'created-at',
  currencyMode: 'grouped',
  dimensions: [{ key: 'model-developer', label: 'Developer' }],
  granularities: ['day', 'week', 'month'],
  defaultPeriod: 'last-30-days',
  comparison: true,
  direction: 'neutral',
  permission: 'delivery.view',
  requires: REQUIRES,
  inclusion:
    'Sum of reported cost and calculated API-equivalent list-price cost across Executions created in the period, grouped by currency.',
})
