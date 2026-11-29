'use client'
import type {
  MergePullRequestResult,
  PullRequestFiles,
  CodePullRequest,
  GitHubUserLink,
} from '@876/projects/code'
import { request } from './request.js'

const base = (repositoryId: string, number: number) =>
  `/api/code/repositories/${encodeURIComponent(repositoryId)}/pull-requests/${number}`

export const codeClient = {
  projectPullRequest: (projectId: string, pullRequestId: string) =>
    request<CodePullRequest>(
      `/api/projects/${encodeURIComponent(projectId)}/code/pull-requests/${encodeURIComponent(pullRequestId)}`
    ),
  files: (repositoryId: string, number: number) =>
    request<PullRequestFiles>(`${base(repositoryId, number)}/files`),
  refresh: (repositoryId: string, number: number) =>
    request<CodePullRequest>(`${base(repositoryId, number)}/reconcile`, {
      method: 'POST',
    }),
  merge: (
    repositoryId: string,
    number: number,
    input: { expectedHeadSha: string; method?: 'merge' | 'squash' | 'rebase' }
  ) =>
    request<MergePullRequestResult>(`${base(repositoryId, number)}/merge`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  branchCopied: (issueRef: string) =>
    request<{ object: 'projects.issue-branch-copied'; name: string }>(
      `/api/issues/${encodeURIComponent(issueRef)}/code/branch-copied`,
      { method: 'POST' }
    ),
  createBranch: (issueRef: string, repositoryId?: string) =>
    request<{
      object: 'projects.issue-branch'
      name: string
      base: string
      url: string
      repositoryId: string
    }>(`/api/issues/${encodeURIComponent(issueRef)}/code/branch`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ repositoryId }),
    }),
  setRepositoryEnabled: (repositoryId: string, enabled: boolean) =>
    request<{ repositoryId: string; enabled: boolean }>(
      `/api/code/repositories/${encodeURIComponent(repositoryId)}/enabled`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ enabled }),
      }
    ),
  applySuggestedRules: () =>
    request<{ created: number; existing: number }>(
      `/api/code/automation/suggested-rules`,
      { method: 'POST' }
    ),
  previewAutomation: (input: {
    trigger: string
    targetBranch?: string | null
    sourceBranch?: string | null
    projectId?: string | null
    teamId?: string | null
    repositoryId?: string | null
    draft?: boolean | null
  }) =>
    request<{
      object: 'projects.automation-preview'
      trigger: string
      active: {
        selectedRuleId: string | null
        noAction: boolean
        reason: string
        candidates: unknown[]
      }
      shadow: {
        selectedRuleId: string | null
        noAction: boolean
        reason: string
        candidates: unknown[]
      }
    }>('/api/automation-rules/preview', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  listUserLinks: () => request<GitHubUserLink[]>(`/api/code/github-user-links`),
  createUserLink: (input: {
    userId: string
    githubUserId: string
    githubLogin: string
  }) =>
    request<GitHubUserLink>(`/api/code/github-user-links`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(input),
    }),
  deleteUserLink: (id: string) =>
    request<{ id: string; deleted: true }>(
      `/api/code/github-user-links/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
}
