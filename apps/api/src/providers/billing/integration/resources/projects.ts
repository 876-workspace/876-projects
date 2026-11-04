import { IntegrationRequest } from '../request.js'
import type { IntegrationRuntime } from '../runtime.js'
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
  BillingTimeBillingSchema,
  BillingTimeUnbilledSummaryListSchema,
  BillingTimeWriteOffResultSchema,
  DeletedBillingProjectResourceSchema,
  InvoiceFromTimeResultSchema,
} from '@876/projects/shared/billing/types/billing-project.schema'
import type {
  BillingProject,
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
  BillingTimeBilling,
  BillingTimeBillingList,
  BillingTimeBillingListParams,
  BillingTimeBillingUpsertParams,
  BillingTimeUnbilledSummaryList,
  BillingTimeWriteOffResult,
  DeletedBillingProjectResource,
  InvoiceFromTimeParams,
  InvoiceFromTimeResult,
  UnbilledSummaryParams,
} from '@876/projects/shared/billing/types/index'

function projectsBase(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/billing-projects`
}

function timeBase(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/time-billings`
}

/**
 * Service-authority Billing Projects.
 *
 * The host BFF calls these with a scoped server credential after resolving
 * internal Time approval through `@876/time`. In particular,
 * `approvedTimeEntryIds` on `createInvoice` is an operator attestation, never
 * a UI claim: the BFF must verify each entry is approved (via `@876/time`)
 * immediately before calling. Billing enforces eligibility server-side and
 * rejects unapproved, unpriced, unbilled-ineligible, or already-allocated time.
 */
export function createIntegrationBillingProjectsResource(runtime: IntegrationRuntime) {
  return {
    list(organizationId: string) {
      return IntegrationRequest<BillingProjectList>(
        runtime,
        { method: 'GET', path: projectsBase(organizationId) },
        BillingProjectListSchema
      )
    },
    create(organizationId: string, params: BillingProjectCreateParams) {
      return IntegrationRequest<BillingProject>(
        runtime,
        { method: 'POST', path: projectsBase(organizationId), body: params },
        BillingProjectSchema
      )
    },
    retrieve(organizationId: string, projectId: string) {
      return IntegrationRequest<BillingProject>(
        runtime,
        { method: 'GET', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}` },
        BillingProjectSchema
      )
    },
    update(organizationId: string, projectId: string, params: BillingProjectUpdateParams) {
      return IntegrationRequest<BillingProject>(
        runtime,
        { method: 'PATCH', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}`, body: params },
        BillingProjectSchema
      )
    },
    del(organizationId: string, projectId: string) {
      return IntegrationRequest<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}` },
        DeletedBillingProjectResourceSchema
      )
    },
    profitability(organizationId: string, projectId: string) {
      return IntegrationRequest<BillingProjectProfitability>(
        runtime,
        { method: 'GET', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/profitability` },
        BillingProjectProfitabilitySchema
      )
    },
    createInvoice(organizationId: string, projectId: string, params: InvoiceFromTimeParams) {
      return IntegrationRequest<InvoiceFromTimeResult>(
        runtime,
        { method: 'POST', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/invoices`, body: params },
        InvoiceFromTimeResultSchema
      )
    },
    listTasks(organizationId: string, projectId: string) {
      return IntegrationRequest<BillingProjectTaskList>(
        runtime,
        { method: 'GET', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/tasks` },
        BillingProjectTaskListSchema
      )
    },
    createTask(organizationId: string, projectId: string, params: BillingProjectTaskCreateParams) {
      return IntegrationRequest<BillingProjectTask>(
        runtime,
        { method: 'POST', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/tasks`, body: params },
        BillingProjectTaskSchema
      )
    },
    updateTask(organizationId: string, projectId: string, taskId: string, params: BillingProjectTaskUpdateParams) {
      return IntegrationRequest<BillingProjectTask>(
        runtime,
        { method: 'PATCH', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}`, body: params },
        BillingProjectTaskSchema
      )
    },
    deleteTask(organizationId: string, projectId: string, taskId: string) {
      return IntegrationRequest<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}` },
        DeletedBillingProjectResourceSchema
      )
    },
    listMembers(organizationId: string, projectId: string) {
      return IntegrationRequest<BillingProjectMemberList>(
        runtime,
        { method: 'GET', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/members` },
        BillingProjectMemberListSchema
      )
    },
    createMember(organizationId: string, projectId: string, params: BillingProjectMemberCreateParams) {
      return IntegrationRequest<BillingProjectMember>(
        runtime,
        { method: 'POST', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/members`, body: params },
        BillingProjectMemberSchema
      )
    },
    updateMember(organizationId: string, projectId: string, memberId: string, params: BillingProjectMemberUpdateParams) {
      return IntegrationRequest<BillingProjectMember>(
        runtime,
        { method: 'PATCH', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}`, body: params },
        BillingProjectMemberSchema
      )
    },
    deleteMember(organizationId: string, projectId: string, memberId: string) {
      return IntegrationRequest<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/members/${encodeURIComponent(memberId)}` },
        DeletedBillingProjectResourceSchema
      )
    },
    listRates(organizationId: string, projectId: string) {
      return IntegrationRequest<BillingProjectRateList>(
        runtime,
        { method: 'GET', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/rates` },
        BillingProjectRateListSchema
      )
    },
    createRate(organizationId: string, projectId: string, params: BillingProjectRateCreateParams) {
      return IntegrationRequest<BillingProjectRate>(
        runtime,
        { method: 'POST', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/rates`, body: params },
        BillingProjectRateSchema
      )
    },
    updateRate(organizationId: string, projectId: string, rateId: string, params: BillingProjectRateUpdateParams) {
      return IntegrationRequest<BillingProjectRate>(
        runtime,
        { method: 'PATCH', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/rates/${encodeURIComponent(rateId)}`, body: params },
        BillingProjectRateSchema
      )
    },
    deleteRate(organizationId: string, projectId: string, rateId: string) {
      return IntegrationRequest<DeletedBillingProjectResource>(
        runtime,
        { method: 'DELETE', path: `${projectsBase(organizationId)}/${encodeURIComponent(projectId)}/rates/${encodeURIComponent(rateId)}` },
        DeletedBillingProjectResourceSchema
      )
    },
    listTimeBillings(organizationId: string, params: BillingTimeBillingListParams = {}) {
      return IntegrationRequest<BillingTimeBillingList>(
        runtime,
        { method: 'GET', path: timeBase(organizationId), query: params as Record<string, string | number | boolean | undefined> },
        BillingTimeBillingListSchema
      )
    },
    unbilledSummary(organizationId: string, params: UnbilledSummaryParams = {}) {
      return IntegrationRequest<BillingTimeUnbilledSummaryList>(
        runtime,
        { method: 'GET', path: `${timeBase(organizationId)}/unbilled-summary`, query: params as Record<string, string | number | boolean | undefined> },
        BillingTimeUnbilledSummaryListSchema
      )
    },
    upsertTimeBilling(organizationId: string, params: BillingTimeBillingUpsertParams) {
      return IntegrationRequest<BillingTimeBilling>(
        runtime,
        { method: 'POST', path: `${timeBase(organizationId)}/upsert`, body: params },
        BillingTimeBillingSchema
      )
    },
    writeOffTimeBillings(organizationId: string, ids: string[]) {
      return IntegrationRequest<BillingTimeWriteOffResult>(
        runtime,
        { method: 'POST', path: `${timeBase(organizationId)}/write-off`, body: { ids } },
        BillingTimeWriteOffResultSchema
      )
    },
  }
}
