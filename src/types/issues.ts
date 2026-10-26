import type { IssueBoardGroupBy } from '@/features/projects/issue-board'
import type {
  IssueDependencyType,
  IssueDisplayState,
  IssueFilter,
  IssueRelationType,
  ListIssuesQuery,
  MyWork,
  Result,
} from '@876/projects/contracts'

export type IssueGroupBy = 'none' | IssueBoardGroupBy

export type IssueSearchParams = {
  github?: 'linked' | 'not-linked' | 'open' | 'closed'
  q?: string
  view?: 'all' | 'mine' | 'created'
  cursor?: string
  archived?: string
  project?: string
  status?: string
  priority?: string
  assignee?: string
  label?: string
  order?: string
  group?: string
  f?: string
  d?: string
}

export type ParsedIssueFilters = {
  query: ListIssuesQuery
  values: IssueSearchParams
  groupBy: IssueGroupBy
  filter?: IssueFilter
  display: IssueDisplayState
}

export type WorkItemOption = {
  id: string
  identifier: string
  title: string
  stateCategory?: string
  stateName?: string
  projectKey?: string
}

export type IssueSearchMatch = {
  id: string
  identifier: string
  title: string
  stateCategory: string
  stateName: string
  projectKey: string
}

export type IssueSearchPage = {
  results: IssueSearchMatch[]
  hasMore: boolean
  nextCursor: string | null
}

export type RelationLink = {
  id: string
  type: IssueRelationType
  directed: boolean
  direction: 'outgoing' | 'incoming'
  item: WorkItemOption
}

export type DependencyLink = {
  id: string
  role: 'predecessor' | 'successor'
  type: IssueDependencyType
  lagMinutes: number
  item: WorkItemOption
}

export type MyWorkResult = Result<MyWork>
