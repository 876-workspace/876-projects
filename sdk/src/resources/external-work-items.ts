import { request } from '../request.js'
import type { Runtime } from '../runtime.js'
import {
  externalWorkItemListSchema,
  externalWorkItemLinkSchema,
  githubPreviewSchema,
  githubPublicationResultSchema,
  githubUpdateResultSchema,
  githubIssueGetSchema,
  githubProjectConfigSchema,
  githubRepositoryConnectionSchema,
  type GitHubPublicationInput,
  type GitHubPublishInput,
  type GitHubLinkInput,
  type GitHubUpdateInput,
  type GitHubConfigInput,
  type GitHubRepositoryInput,
} from '../types/external-work-item.js'
import { deletedSchema } from '../types.js'

const root = (org: string) => `/v1/organizations/${encodeURIComponent(org)}`
const issuePath = (org: string, issue: string) =>
  `${root(org)}/issues/${encodeURIComponent(issue)}`

export function createExternalWorkItemsResource(runtime: Runtime) {
  return {
    list(org: string, issue: string) {
      return request(
        runtime,
        { method: 'GET', path: `${issuePath(org, issue)}/external-work-items` },
        externalWorkItemListSchema
      )
    },
    preview(org: string, issue: string, input: GitHubPublicationInput) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${issuePath(org, issue)}/github/preview`,
          body: input,
        },
        githubPreviewSchema
      )
    },
    publish(org: string, issue: string, input: GitHubPublishInput) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${issuePath(org, issue)}/github/publish`,
          body: input,
        },
        githubPublicationResultSchema
      )
    },
    link(org: string, issue: string, input: GitHubLinkInput) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${issuePath(org, issue)}/github/link`,
          body: input,
        },
        externalWorkItemLinkSchema
      )
    },
    retrieve(org: string, issue: string, id: string) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${issuePath(org, issue)}/github/${encodeURIComponent(id)}`,
        },
        githubIssueGetSchema
      )
    },
    refresh(org: string, issue: string, id: string, actorUserId?: string) {
      return request(
        runtime,
        {
          method: 'POST',
          path: `${issuePath(org, issue)}/github/${encodeURIComponent(id)}/refresh`,
          body: { actorUserId },
        },
        externalWorkItemLinkSchema
      )
    },
    update(org: string, issue: string, id: string, input: GitHubUpdateInput) {
      return request(
        runtime,
        {
          method: 'PATCH',
          path: `${issuePath(org, issue)}/github/${encodeURIComponent(id)}`,
          body: input,
        },
        githubUpdateResultSchema
      )
    },
    del(org: string, issue: string, id: string, actorUserId?: string) {
      return request(
        runtime,
        {
          method: 'DELETE',
          path: `${issuePath(org, issue)}/github/${encodeURIComponent(id)}`,
          body: { actorUserId },
        },
        deletedSchema
      )
    },
    getConfig(org: string, project: string) {
      return request(
        runtime,
        {
          method: 'GET',
          path: `${root(org)}/projects/${encodeURIComponent(project)}/github`,
        },
        githubProjectConfigSchema
      )
    },
    setConfig(org: string, project: string, input: GitHubConfigInput) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(org)}/projects/${encodeURIComponent(project)}/github`,
          body: input,
        },
        githubProjectConfigSchema
      )
    },
    connectRepository(
      org: string,
      repository: string,
      input: GitHubRepositoryInput
    ) {
      return request(
        runtime,
        {
          method: 'PUT',
          path: `${root(org)}/repositories/${encodeURIComponent(repository)}/github`,
          body: input,
        },
        githubRepositoryConnectionSchema
      )
    },
  }
}
