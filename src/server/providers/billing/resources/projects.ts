import { Request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  BillingProjectListSchema,
  BillingProjectMemberListSchema,
  BillingProjectMemberSchema,
  BillingProjectProfitabilitySchema,
  BillingProjectRateListSchema,
  BillingProjectRateSchema,
  BillingProjectSchema,
  BillingProjectTaskListSchema,
  BillingProjectTaskSchema,
  BillingTimeBillingListSchema,
  BillingTimeUnbilledSummaryListSchema,
  BillingTimeWriteOffResultSchema,
  DeletedBillingProjectResourceSchema,
} from '@876/projects/shared/billing/types/billing-project.schema'
import type {
  BillingProjectCreateParams,
  BillingProjectList,
  BillingProjectMember,
  BillingProjectMemberCreateParams,
  BillingProjectMemberList,
  BillingProjectMemberUpdateParams,
  BillingProjectProfitability,
  BillingProjectRate,
  BillingProjectRateCreateParams,
  BillingProjectRateList,
  BillingProjectRateUpdateParams,
  BillingProjectTask,
  BillingProjectTaskCreateParams,
  BillingProjectTaskList,
  BillingProjectTaskUpdateParams,
  BillingProjectUpdateParams,
  BillingTimeBillingList,
  BillingTimeBillingListParams,
  BillingTimeUnbilledSummaryList,
  BillingTimeWriteOffResult,
  DeletedBillingProjectResource,
  RequestOptions,
  UnbilledSummaryParams,
} from '@876/projects/shared/billing/types/index'

const path = (base: string, id?: string) => (id ? `${base}/${encodeURIComponent(id)}` : base)

/** `billing.projects.*` — tenant-scoped billing project operations. */
export function createBillingProjectsResource(runtime: Runtime) {
  return {
    list(options?: RequestOptions) {
      return Request<BillingProjectList>(
        runtime,
        { method: 'GET', path: '/api/v1/projects', signal: options?.signal },
        BillingProjectListSchema
      )
    },
    create(params: BillingProjectCreateParams, options?: RequestOptions) {
      return Request<import('@876/projects/shared/billing/types/index').BillingProject>(
        runtime,
        { method: 'POST', path: '/api/v1/projects', body: params, signal: options?.signal },
        BillingProjectSchema
      )
    },
    retrieve(id: string, options?: RequestOptions) {
      return Request<import('@876/projects/shared/billing/types/index').BillingProject>(
        runtime,
        { method: 'GET', path: path('/api/v1/projects', id), signal: options?.signal },
        BillingProjectSchema
      )
    },
    update(id: string, params: BillingProjectUpdateParams, options?: RequestOptions) {
      return Request<import('@876/projects/shared/billing/types/index').BillingProject>(
        runtime,
        { method: 'PATCH', path: path('/api/v1/projects', id), body: params, signal: options?.signal },
        BillingProjectSchema
      )
    },
    del(id: string, options?: RequestOptions) {
      return Request<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: path('/api/v1/projects', id), signal: options?.signal },
        DeletedBillingProjectResourceSchema
      )
    },
    profitability(id: string, options?: RequestOptions) {
      return Request<BillingProjectProfitability>(
        runtime,
        { method: 'GET', path: `/api/v1/projects/${encodeURIComponent(id)}/profitability`, signal: options?.signal },
        BillingProjectProfitabilitySchema
      )
    },
  }
}

/** `billing.projectTasks.*` — tenant-scoped project task operations. */
export function createBillingProjectTasksResource(runtime: Runtime) {
  const base = (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}/tasks`
  return {
    list(projectId: string, options?: RequestOptions) {
      return Request<BillingProjectTaskList>(
        runtime,
        { method: 'GET', path: base(projectId), signal: options?.signal },
        BillingProjectTaskListSchema
      )
    },
    create(projectId: string, params: BillingProjectTaskCreateParams, options?: RequestOptions) {
      return Request<BillingProjectTask>(
        runtime,
        { method: 'POST', path: base(projectId), body: params, signal: options?.signal },
        BillingProjectTaskSchema
      )
    },
    update(projectId: string, taskId: string, params: BillingProjectTaskUpdateParams, options?: RequestOptions) {
      return Request<BillingProjectTask>(
        runtime,
        { method: 'PATCH', path: `${base(projectId)}/${encodeURIComponent(taskId)}`, body: params, signal: options?.signal },
        BillingProjectTaskSchema
      )
    },
    del(projectId: string, taskId: string, options?: RequestOptions) {
      return Request<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${base(projectId)}/${encodeURIComponent(taskId)}`, signal: options?.signal },
        DeletedBillingProjectResourceSchema
      )
    },
  }
}

/** `billing.projectMembers.*` — tenant-scoped project member operations. */
export function createBillingProjectMembersResource(runtime: Runtime) {
  const base = (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}/members`
  return {
    list(projectId: string, options?: RequestOptions) {
      return Request<BillingProjectMemberList>(
        runtime,
        { method: 'GET', path: base(projectId), signal: options?.signal },
        BillingProjectMemberListSchema
      )
    },
    create(projectId: string, params: BillingProjectMemberCreateParams, options?: RequestOptions) {
      return Request<BillingProjectMember>(
        runtime,
        { method: 'POST', path: base(projectId), body: params, signal: options?.signal },
        BillingProjectMemberSchema
      )
    },
    update(projectId: string, memberId: string, params: BillingProjectMemberUpdateParams, options?: RequestOptions) {
      return Request<BillingProjectMember>(
        runtime,
        { method: 'PATCH', path: `${base(projectId)}/${encodeURIComponent(memberId)}`, body: params, signal: options?.signal },
        BillingProjectMemberSchema
      )
    },
    del(projectId: string, memberId: string, options?: RequestOptions) {
      return Request<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${base(projectId)}/${encodeURIComponent(memberId)}`, signal: options?.signal },
        DeletedBillingProjectResourceSchema
      )
    },
  }
}

/** `billing.projectRates.*` — tenant-scoped effective-dated rate operations. */
export function createBillingProjectRatesResource(runtime: Runtime) {
  const base = (projectId: string) => `/api/v1/projects/${encodeURIComponent(projectId)}/rates`
  return {
    list(projectId: string, options?: RequestOptions) {
      return Request<BillingProjectRateList>(
        runtime,
        { method: 'GET', path: base(projectId), signal: options?.signal },
        BillingProjectRateListSchema
      )
    },
    create(projectId: string, params: BillingProjectRateCreateParams, options?: RequestOptions) {
      return Request<BillingProjectRate>(
        runtime,
        { method: 'POST', path: base(projectId), body: params, signal: options?.signal },
        BillingProjectRateSchema
      )
    },
    update(projectId: string, rateId: string, params: BillingProjectRateUpdateParams, options?: RequestOptions) {
      return Request<BillingProjectRate>(
        runtime,
        { method: 'PATCH', path: `${base(projectId)}/${encodeURIComponent(rateId)}`, body: params, signal: options?.signal },
        BillingProjectRateSchema
      )
    },
    del(projectId: string, rateId: string, options?: RequestOptions) {
      return Request<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${base(projectId)}/${encodeURIComponent(rateId)}`, signal: options?.signal },
        DeletedBillingProjectResourceSchema
      )
    },
  }
}

/** `billing.timeBillings.*` — tenant-scoped time-to-billing facts. */
export function createBillingTimeBillingsResource(runtime: Runtime) {
  return {
    list(params: BillingTimeBillingListParams = {}, options?: RequestOptions) {
      return Request<BillingTimeBillingList>(
        runtime,
        { method: 'GET', path: '/api/v1/time-billings', query: params as Record<string, string | number | boolean | undefined>, signal: options?.signal },
        BillingTimeBillingListSchema
      )
    },
    unbilledSummary(params: UnbilledSummaryParams = {}, options?: RequestOptions) {
      return Request<BillingTimeUnbilledSummaryList>(
        runtime,
        { method: 'GET', path: '/api/v1/time-billings/unbilled-summary', query: params as Record<string, string | number | boolean | undefined>, signal: options?.signal },
        BillingTimeUnbilledSummaryListSchema
      )
    },
    writeOff(ids: string[], options?: RequestOptions) {
      return Request<BillingTimeWriteOffResult>(
        runtime,
        { method: 'POST', path: '/api/v1/time-billings/write-off', body: { ids }, signal: options?.signal },
        BillingTimeWriteOffResultSchema
      )
    },

  }
}

export function createBillingProjectsResources(runtime: Runtime) {
  return {
    projects: createBillingProjectsResource(runtime),
    projectTasks: createBillingProjectTasksResource(runtime),
    projectMembers: createBillingProjectMembersResource(runtime),
    projectRates: createBillingProjectRatesResource(runtime),
    timeBillings: createBillingTimeBillingsResource(runtime),
  }
}
