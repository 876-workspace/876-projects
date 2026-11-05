import {
  integrationRequest,
  type IntegrationRuntime,
} from '../integration-request.js'
import {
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
