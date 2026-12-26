import { defineReport } from '../definition.js'
import {
  CHARTABLE,
  EXPORTABLE,
  column,
  filter,
  groupable,
  requiredPeriod,
  sum,
} from './columns.js'

const executionReport = {
  ...requiredPeriod('created-at'),
  category: 'executions',
  permission: 'delivery.view',
  scopes: ['organization', 'project', 'user'] as (
    'organization' | 'project' | 'user'
  )[],
  requires: { modules: ['reports', 'delivery'] },
}
const USER_SCOPE =
  'A user scope means the Executions of Runs that user created.'

export const executionSummary = defineReport({
  ...executionReport,
  key: 'execution-summary',
  name: 'Agent session summary',
  description: 'Agent sessions by outcome.',
  grain: 'One row per outcome',
  lifecycle: `Executions created in the period, by current status. With the record filter set to report, submitted Execution Reports by result, selected by submission date. ${USER_SCOPE}`,
  columns: [
    groupable('outcome', 'Outcome', 'enum'),
    groupable('role', 'Role', 'enum'),
    groupable('model', 'Model'),
    groupable('harness', 'Harness'),
    groupable('route', 'Route'),
    groupable('accepted', 'Accepted', 'boolean'),
    sum('records', 'Count'),
  ],
  filters: [filter('record', 'Record', 'enum', ['eq'])],
  defaultSort: [{ field: 'records', direction: 'desc' }],
  groupings: ['outcome', 'role', 'model', 'harness', 'route', 'accepted'],
  defaultGroup: ['outcome'],
  capabilities: CHARTABLE,
  reconciles: [],
})

export const executionDetails = defineReport({
  ...executionReport,
  key: 'execution-details',
  name: 'Agent session details',
  description: 'Every agent session in the period.',
  grain: 'One row per execution',
  lifecycle: `Executions created in the period. ${USER_SCOPE}`,
  columns: [
    column('id', 'Execution ID', 'id'),
    column('created-at', 'Created', 'date'),
    column('status', 'Status', 'enum'),
    column('role', 'Role', 'enum'),
    column('model', 'Model'),
    column('harness', 'Harness'),
    column('route', 'Route'),
    column('project', 'Project ID', 'id'),
    column('issue', 'Issue'),
    column('run', 'Run ID', 'id', { defaultVisible: false }),
    column('started-at', 'Started', 'date'),
    column('finished-at', 'Finished', 'date'),
    column('duration-seconds', 'Duration (seconds)', 'number'),
    column('accepted', 'Accepted', 'boolean'),
    column('result', 'Result', 'enum'),
  ],
  filters: [
    filter('status', 'Status', 'enum'),
    filter('role', 'Role', 'enum'),
    filter('model', 'Model'),
    filter('harness', 'Harness'),
    filter('route', 'Route'),
    filter('project', 'Project', 'id'),
  ],
  defaultSort: [{ field: 'created-at', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: [],
})

export const executionRetries = defineReport({
  ...executionReport,
  key: 'execution-retries',
  name: 'Retried work',
  description: 'Issues that needed more than one agent session.',
  grain: 'One row per Issue with more than one execution',
  lifecycle: `Issues with more than one Execution created in the period. A retry is a later attempt at the same Brief. ${USER_SCOPE}`,
  columns: [
    column('issue', 'Issue ID', 'id', { defaultVisible: false }),
    column('identifier', 'Issue'),
    column('title', 'Title'),
    column('project', 'Project ID', 'id', { defaultVisible: false }),
    sum('executions', 'Executions'),
    sum('retries', 'Retries'),
    sum('quota-exhausted', 'Quota exhausted'),
    sum('failed', 'Failed'),
    sum('killed', 'Killed'),
  ],
  filters: [filter('project', 'Project', 'id')],
  defaultSort: [{ field: 'executions', direction: 'desc' }],
  capabilities: EXPORTABLE,
  reconciles: [],
})

const usageColumns = [
  column('key', 'Key'),
  column('label', 'Name'),
  column('requested', 'Requested effort', 'boolean', { defaultVisible: false }),
  sum('executions', 'Executions'),
  sum('orchestrator', 'Orchestrators'),
  sum('implementer', 'Implementers'),
  sum('reviewer', 'Reviewers'),
  sum('researcher', 'Researchers'),
  sum('verifier', 'Verifiers'),
  sum('completed', 'Completed'),
  sum('failed', 'Failed'),
  sum('final-reports', 'Final reports'),
  column('average-duration-ms', 'Average duration (ms)', 'number'),
  column('distinct-runs', 'Runs', 'number'),
  column('distinct-issues', 'Issues', 'number'),
  sum('input-tokens', 'Input tokens'),
  sum('cached-input-tokens', 'Cached input tokens'),
  sum('output-tokens', 'Output tokens'),
  sum('reasoning-tokens', 'Reasoning tokens'),
  column('api-value', 'API-price value', 'string', { align: 'right' }),
  column('currency', 'Currency'),
  sum('unpriced-requests', 'Unpriced requests'),
  column('cash', 'Paid', 'string', { align: 'right' }),
  column('cash-currency', 'Paid currency'),
  column('cash-state', 'Payment', 'enum'),
  sum('unknown-funding-requests', 'Requests with unknown payment'),
  column('restricted', 'Payment is restricted', 'boolean', {
    defaultVisible: false,
  }),
]

function usageReport<const K extends string>(
  key: K,
  name: string,
  subject: string
) {
  return defineReport({
    ...executionReport,
    key,
    name,
    description: `Agent sessions by ${subject}.`,
    grain: `One row per ${subject}`,
    lifecycle: `Executions created in the period. ${USER_SCOPE}`,
    columns: usageColumns,
    filters: [
      filter('key', 'Key'),
      filter('developer', 'Developer', 'string', ['eq']),
      filter('family', 'Family', 'string', ['eq']),
      filter('model', 'Model', 'string', ['eq']),
      filter('effort', 'Effort', 'string', ['eq']),
    ],
    defaultSort: [{ field: 'executions', direction: 'desc' }],
    capabilities: CHARTABLE,
    reconciles: [],
  })
}

export const developerUsage = usageReport(
  'developer-usage',
  'Developer usage',
  'model developer'
)
export const familyRootUsage = usageReport(
  'family-root-usage',
  'Top-level family usage',
  'top-level model family'
)
export const familyUsage = usageReport(
  'family-usage',
  'Family usage',
  'model family'
)
export const modelUsage = usageReport('model-usage', 'Model usage', 'model')
export const effortUsage = usageReport(
  'effort-usage',
  'Effort usage',
  'reasoning effort'
)
export const modelEffortUsage = usageReport(
  'model-effort-usage',
  'Model and effort usage',
  'model and effort'
)
export const harnessUsage = usageReport(
  'harness-usage',
  'Harness usage',
  'harness'
)
export const providerUsage = usageReport(
  'provider-usage',
  'Provider usage',
  'model provider'
)
export const routeUsage = usageReport('route-usage', 'Route usage', 'route')

export const orchestration = defineReport({
  ...executionReport,
  key: 'orchestration',
  name: 'Orchestration',
  description: 'Which models and harnesses orchestrate, and how much.',
  grain: 'One row per orchestrating model or harness',
  lifecycle: `Executions with the orchestrator role created in the period. ${USER_SCOPE}`,
  columns: [column('section', 'Section', 'enum'), ...usageColumns],
  filters: [filter('section', 'Section', 'enum')],
  defaultSort: [{ field: 'executions', direction: 'desc' }],
  capabilities: CHARTABLE,
  reconciles: [],
})
