import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import type { RequestOptions } from '../types.js'
import {
  issueIntakeFormSchema,
  issueIntakeFormsSchema,
  issueIntakeReceiptSchema,
  type CreateIssueIntakeFormInput,
  type SubmitIssueIntakeFormInput,
} from '../types/issue-intake.js'

function root(organizationId: string) {
  return `/v1/organizations/${encodeURIComponent(organizationId)}/issue-intake`
}
export interface IssueIntakeActorOptions extends RequestOptions {
  actorMembershipId?: string
}
function headers(options: IssueIntakeActorOptions) {
  return options.actorMembershipId
    ? { 'x-actor-membership-id': options.actorMembershipId }
    : undefined
}

export function createIssueIntakeResource(runtime: Runtime) {
  return {
    list(organizationId: string, options: IssueIntakeActorOptions = {}) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId),
          headers: headers(options),
          signal: options.signal,
        },
        issueIntakeFormsSchema
      )
    },
    create(
      organizationId: string,
      body: CreateIssueIntakeFormInput,
      options: IssueIntakeActorOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path: root(organizationId),
          body,
          headers: headers(options),
          signal: options.signal,
        },
        issueIntakeFormSchema
      )
    },
    retrieve(
      organizationId: string,
      formId: string,
      options: IssueIntakeActorOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'GET',
          path: root(organizationId) + '/' + encodeURIComponent(formId),
          headers: headers(options),
          signal: options.signal,
        },
        issueIntakeFormSchema
      )
    },
    close(
      organizationId: string,
      formId: string,
      options: IssueIntakeActorOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path:
            root(organizationId) + '/' + encodeURIComponent(formId) + '/close',
          headers: headers(options),
          signal: options.signal,
        },
        issueIntakeFormSchema
      )
    },
    submit(
      organizationId: string,
      formId: string,
      body: SubmitIssueIntakeFormInput,
      options: IssueIntakeActorOptions = {}
    ) {
      return request(
        runtime,
        {
          method: 'POST',
          path:
            root(organizationId) + '/' + encodeURIComponent(formId) + '/submit',
          body,
          headers: headers(options),
          signal: options.signal,
        },
        issueIntakeReceiptSchema
      )
    },
  }
}
