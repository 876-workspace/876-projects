import {
  integrationRequest,
  integrationRequestText,
  type IntegrationRuntime,
} from '../integration-request.js'
import {
  linearPersonListSchema,
  linearReportSchema,
  importJobListSchema,
  importJobRowListSchema,
  importJobSchema,
  type CreateImportJobInput,
  type StartGitHubImportInput,
  type StartLinearImportInput,
  type IntegrationRequestOptions,
} from '../integration-schemas.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/import-jobs`
}

export function createImportJobsResource(runtime: IntegrationRuntime) {
  return {
    create(
      organizationId: string,
      input: CreateImportJobInput,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: root(organizationId),
          body: input,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    /** Starts a GitHub import: a dry-run job whose first pages are fetched. */
    startGitHub(
      organizationId: string,
      input: StartGitHubImportInput,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: `${root(organizationId)}/github`,
          body: input,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    /** Continues a paused or partially fetched GitHub import on the same job. */
    resumeGitHub(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/resume`,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    /**
     * Starts a Linear API import. The token is sent once, sealed server-side
     * and never returned. Read progress with retrieve (fetchStatus, pausedUntil).
     */
    startLinear(
      organizationId: string,
      input: StartLinearImportInput,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: `${root(organizationId)}/linear`,
          body: input,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    /** Continues a paused or partially fetched Linear import on the same job. */
    resumeLinear(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/linear/resume`,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    /** Linear users of a fetched job and the 876 members they currently map to. */
    listLinearPeople(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/linear/people`,
          signal: options.signal,
        },
        linearPersonListSchema
      )
    },
    /** Maps a Linear user to a 876 member, or null to keep historical attribution only. */
    mapLinearPerson(
      organizationId: string,
      jobId: string,
      linearId: string,
      userId: string | null,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'PUT',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/linear/people/${encodeURIComponent(linearId)}`,
          body: { userId },
          signal: options.signal,
        },
        linearPersonListSchema
      )
    },
    /** The reconciliation report of a committed Linear job, as JSON. */
    retrieveLinearReport(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/linear/report`,
          signal: options.signal,
        },
        linearReportSchema
      )
    },
    /** The same report as CSV text. */
    downloadLinearReportCsv(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequestText(runtime, 'internal', {
        method: 'GET',
        path: `${root(organizationId)}/${encodeURIComponent(jobId)}/linear/report?format=csv`,
        signal: options.signal,
      })
    },
    list(organizationId: string, options: IntegrationRequestOptions = {}) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: root(organizationId),
          signal: options.signal,
        },
        importJobListSchema
      )
    },
    retrieve(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}`,
          signal: options.signal,
        },
        importJobSchema
      )
    },
    listRows(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'GET',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/rows`,
          signal: options.signal,
        },
        importJobRowListSchema
      )
    },
    commit(
      organizationId: string,
      jobId: string,
      options: IntegrationRequestOptions = {}
    ) {
      return integrationRequest(
        runtime,
        'internal',
        {
          method: 'POST',
          path: `${root(organizationId)}/${encodeURIComponent(jobId)}/commit`,
          signal: options.signal,
        },
        importJobSchema
      )
    },
  }
}
