import {
  PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS,
  projectsApiLongTimeoutMs,
} from '../request-timeout.js'
import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  runFinalizeResultSchema,
  workflowBlueprintSchema,
  type LayoutCondition,
  type RequestOptions,
  type RunFinalizeInput,
  type RunFinalizeResult,
  type WorkflowBlueprint,
} from '../types.js'

export interface BlueprintTransitionInput {
  fromStateKey?: string | null
  toStateKey: string
  name: string
  requiredPermission?: string | null
  requiredFieldKeys?: string[]
  fieldCriteria?: LayoutCondition[]
  requiresComment?: boolean
}

export interface PutBlueprintInput {
  transitions: BlueprintTransitionInput[]
}

function root(organizationId: string, workItemTypeId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/workflows/${encodeURIComponent(workItemTypeId)}/blueprint`
}

export function createWorkflowsResource(runtime: Runtime) {
  return {
    getBlueprint(
      organizationId: string,
      workItemTypeId: string,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId, workItemTypeId),
          signal: options.signal,
        },
        workflowBlueprintSchema
      )
    },
    putBlueprint(
      organizationId: string,
      workItemTypeId: string,
      input: PutBlueprintInput,
      options: RequestOptions = {}
    ): Promise<import('../types.js').Result<WorkflowBlueprint>> {
      return request(
        runtime,
        {
          method: 'PUT',
          path: root(organizationId, workItemTypeId),
          body: input,
          signal: options.signal,
        },
        workflowBlueprintSchema
      )
    },
    runFinalize(
      organizationId: string,
      input: RunFinalizeInput & { runId: string },
      options: RequestOptions = {}
    ): Promise<import('../types.js').Result<RunFinalizeResult>> {
      return request(
        runtime,
        {
          method: 'POST',
          path: `/v1/organizations/${encodeURIComponent(organizationId)}/workflows/run.finalize`,
          body: input,
          signal: options.signal,
          timeoutMs: projectsApiLongTimeoutMs(
            PROJECTS_API_RUN_FINALIZE_TIMEOUT_MS
          ),
        },
        runFinalizeResultSchema
      )
    },
  }
}
