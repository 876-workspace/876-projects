import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  automationRuleListSchema,
  automationRuleSchema,
  automationPreviewSchema,
  automationRunListSchema,
  automationTestSchema,
  deletedSchema,
  type AutomationAction,
  type AutomationDateOffset,
  type AutomationTrigger,
  type DevelopmentConditions,
  type LayoutCondition,
  type RequestOptions,
} from '../types.js'

export interface CreateAutomationRuleInput {
  projectId?: string | null
  name: string
  enabled?: boolean
  trigger: AutomationTrigger
  dateOffset?: AutomationDateOffset | null
  conditions?: LayoutCondition[]
  actions: AutomationAction[]
  webhookSecret?: string | null
  /** development.* rules default to shadow: they record SHADOW_ONLY runs and change nothing. */
  mode?: 'active' | 'shadow'
  priority?: number
  teamId?: string | null
  developmentConditions?: DevelopmentConditions
}

export interface UpdateAutomationRuleInput {
  mode?: 'active' | 'shadow'
  priority?: number
  teamId?: string | null
  developmentConditions?: DevelopmentConditions
  projectId?: string | null
  name?: string
  enabled?: boolean
  trigger?: AutomationTrigger
  dateOffset?: AutomationDateOffset | null
  conditions?: LayoutCondition[]
  actions?: AutomationAction[]
  webhookSecret?: string | null
}

export interface PreviewAutomationRulesInput {
  trigger: AutomationTrigger
  projectId?: string | null
  teamId?: string | null
  repositoryId?: string | null
  targetBranch?: string | null
  sourceBranch?: string | null
  draft?: boolean | null
}

export interface TestAutomationRuleInput {
  subjectId: string
  changedProperties?: string[]
  projectId?: string
}

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/automation-rules`
}

export function createAutomationRulesResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId),
          signal: options.signal,
        },
        automationRuleListSchema
      )
    },
    create(
      organizationId: string,
      input: CreateAutomationRuleInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        automationRuleSchema
      )
    },
    retrieve(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          signal: options.signal,
        },
        automationRuleSchema
      )
    },
    update(
      organizationId: string,
      id: string,
      input: UpdateAutomationRuleInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          body: input,
          signal: options.signal,
        },
        automationRuleSchema
      )
    },
    remove(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${root(organizationId)}/${encodeURIComponent(id)}`,
          signal: options.signal,
        },
        deletedSchema
      )
    },
    listRuns(organizationId: string, id: string, options: RequestOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/runs`,
          signal: options.signal,
        },
        automationRunListSchema
      )
    },
    /** Evaluates a sample development event against saved rules. Writes nothing. */
    preview(
      organizationId: string,
      input: PreviewAutomationRulesInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/preview`,
          body: input,
          signal: options.signal,
        },
        automationPreviewSchema
      )
    },
    test(
      organizationId: string,
      id: string,
      input: TestAutomationRuleInput,
      options: RequestOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(id)}/test`,
          body: input,
          signal: options.signal,
        },
        automationTestSchema
      )
    },
  }
}
