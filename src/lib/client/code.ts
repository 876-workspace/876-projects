'use client'
import type {
  MergePullRequestResult,
  PullRequestFiles,
  CodePullRequest,
} from '@876/projects/code'
import { request } from './request.js'

const base = (repositoryId: string, number: number) =>
  `/api/code/repositories/${encodeURIComponent(repositoryId)}/pull-requests/${number}`

export const codeClient = {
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
}
