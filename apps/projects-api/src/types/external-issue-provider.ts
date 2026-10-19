import type {
  ExternalIssue,
  GitHubCapabilities,
} from '@876/projects/external-work-items'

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
      state?: 'open' | 'closed'
    }
  ): Promise<ExternalIssue>
}
