export enum IssueStatus {
  Open = 'open',
  Closed = 'closed',
}

export interface ProjectRef {
  id: string
  key: string
}

export interface Issue {
  id: string
  title: string
  status: IssueStatus
  project?: ProjectRef
}

export interface ListIssuesParams {
  status?: IssueStatus
  limit?: number
}

export type Project = {
  id: string
  name: string
}

export interface CreateProjectInput {
  name: string
}
