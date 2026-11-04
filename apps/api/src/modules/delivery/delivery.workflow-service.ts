import { workflowTemplateSchema, type BriefKind, type WorkflowTemplate } from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import * as issues from '../issues/index.js'
import { assertRunMutable, resolveEnabledTenant, resolveRun } from './delivery.service.js'
import * as repository from './delivery.repository.js'
import { serializeBrief } from './delivery.serializers.js'

export const workflowTemplates: Record<WorkflowTemplate, readonly BriefKind[]> = {
  'research-only': ['research'],
  'research-then-implement': ['research', 'plan', 'implementation', 'review'],
  'implement-review': ['implementation', 'review'],
}

export async function applyWorkflow(organizationId: string, runId: string, template: WorkflowTemplate) {
  const parsed = workflowTemplateSchema.safeParse(template)
  if (!parsed.success) return { data: null, error: getError('projects/invalid-request') }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const run = await resolveRun(tenant.data.id, runId)
  if (run.error) return run
  const immutable = assertRunMutable(run.data)
  if (immutable) return { data: null, error: immutable }
  const issue = await issues.retrieve(organizationId, run.data.issueId)
  if (issue.error) return issue
  const rows = await repository.applyWorkflowBriefs(tenant.data.id, runId, template, workflowTemplates[template], issue.data.title)
  if (rows === null) return { data: null, error: getError('projects/run-immutable') }
  return { data: rows.map(serializeBrief), error: null }
}
