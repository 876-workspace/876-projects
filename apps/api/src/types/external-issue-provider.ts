import type {
  ExternalIssue,
  GitHubCapabilities,
} from '@876/projects/external-work-items'

export type { ExternalIssue, GitHubCapabilities }

export type AuthorizedExternalRepository = {
  id: string
  name: string
  defaultBranch: string
  capabilities: GitHubCapabilities
  issueTypes: { id: string; name: string }[]
}
export type PullRequestChangedFile = {
  path: string
  oldPath?: string
  status: 'added' | 'modified' | 'deleted' | 'renamed' | 'renamed-edited'
}
export type ExternalIssueComment = {
  id: string
  body: string
  authorLogin?: string
  authorGithubUserId?: string
  createdAt: number
}

export interface ExternalIssueProvider {
  repository: AuthorizedExternalRepository
  getIssue(number: number): Promise<ExternalIssue>
  listPullRequestFiles(
    pullRequestNumber: number
  ): Promise<PullRequestChangedFile[]>
  searchIssues(title: string): Promise<ExternalIssue[]>
  recoverPublication(
    token: string,
    since: number
  ): Promise<ExternalIssue | null>
  createIssue(title: string, body: string): Promise<ExternalIssue>
  updateIssue(
    number: number,
    input: {
      title?: string
      body?: string
      type?: string
      labels?: string[]
      assignees?: string[]
      state?: 'open' | 'closed'
    }
  ): Promise<ExternalIssue>
  listIssues?(options?: {
    state?: 'open' | 'closed' | 'all'
    page?: number
    perPage?: number
    since?: number
  }): Promise<{ issues: ExternalIssue[]; hasMore: boolean; nextPage?: number }>
  getIssueComment?(commentId: number | string): Promise<ExternalIssueComment>
  listIssueComments?(
    issueNumber: number,
    options?: { page?: number; perPage?: number }
  ): Promise<ExternalIssueComment[]>
  createIssueComment?(
    issueNumber: number,
    body: string
  ): Promise<ExternalIssueComment>
  updateIssueComment?(
    commentId: number | string,
    body: string
  ): Promise<ExternalIssueComment>
  deleteIssueComment?(commentId: number | string): Promise<void>
}
