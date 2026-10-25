'use client'
import type {
  ExternalWorkItemLink,
  GitHubPublicationInput,
  GitHubPublishInput,
  GitHubLinkInput,
  GitHubPreview,
  GitHubUpdateInput,
  GitHubConfigInput,
  GitHubRepositoryInput,
} from '@876/projects/external-work-items'
import type { z } from 'zod'
import type {
  githubIssueGetSchema,
  githubPublicationResultSchema,
  githubUpdateResultSchema,
} from '@876/projects/external-work-items'
import { request } from './request.js'

import type { Repository, ProjectRepository } from '@876/projects/contracts'

const root = (issue: string) =>
  `/api/issues/${encodeURIComponent(issue)}/github`
const json = (body: unknown, method = 'POST') => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})
export const externalWorkItemsClient = {
  registerRepository: (name: string, defaultBranch: string) =>
    request<Repository>('/api/repositories', json({ name, defaultBranch })),
  associateRepository: (projectId: string, repositoryId: string) =>
    request<ProjectRepository>(
      `/api/projects/${encodeURIComponent(projectId)}/repositories`,
      json({ repositoryId })
    ),
  preview: (issue: string, input: GitHubPublicationInput) =>
    request<GitHubPreview>(`${root(issue)}/preview`, json(input)),
  publish: (issue: string, input: GitHubPublishInput) =>
    request<z.infer<typeof githubPublicationResultSchema>>(
      `${root(issue)}/publish`,
      json(input)
    ),
  link: (issue: string, input: GitHubLinkInput) =>
    request<ExternalWorkItemLink>(`${root(issue)}/link`, json(input)),
  get: (issue: string, id: string) =>
    request<z.infer<typeof githubIssueGetSchema>>(
      `${root(issue)}/${encodeURIComponent(id)}`
    ),
  refresh: (issue: string, id: string) =>
    request<ExternalWorkItemLink>(
      `${root(issue)}/${encodeURIComponent(id)}/refresh`,
      json({})
    ),
  update: (issue: string, id: string, input: GitHubUpdateInput) =>
    request<z.infer<typeof githubUpdateResultSchema>>(
      `${root(issue)}/${encodeURIComponent(id)}`,
      json(input, 'PATCH')
    ),
  unlink: (issue: string, id: string) =>
    request<{ deleted: true }>(`${root(issue)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  configure: (project: string, input: GitHubConfigInput) =>
    request(
      `/api/projects/${encodeURIComponent(project)}/github`,
      json(input, 'PUT')
    ),
  connect: (repository: string, input: GitHubRepositoryInput) =>
    request(
      `/api/repositories/${encodeURIComponent(repository)}/github`,
      json(input, 'PUT')
    ),
}
