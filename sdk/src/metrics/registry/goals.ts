import { defineMetric } from '../definition.js'

export const goalsOpen = defineMetric({
  owner: 'projects',
  category: 'goals',
  key: 'goals-open',
  name: 'Open Goals',
  description: 'How many Goals are still being worked toward.',
  scopes: ['organization', 'project'],
  unit: 'count',
  temporal: 'snapshot',
  dateField: null,
  currencyMode: 'none',
  dimensions: [],
  granularities: [],
  defaultPeriod: null,
  comparison: false,
  direction: 'neutral',
  permission: 'projects.view',
  requires: { modules: ['goals'] },
  inclusion: 'Goals with status open that are not deleted.',
})
