import type {
  IssueDependencyType,
  IssueRelationType,
  MyWork,
  MyWorkSchedule,
  Result,
} from '@876/projects/contracts'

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
export type MyWorkScheduleResult = Result<MyWorkSchedule>
