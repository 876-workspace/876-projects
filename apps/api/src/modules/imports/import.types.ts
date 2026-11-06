import type { LinearAttachment, LinearComment } from './linear-import.types.js'

export type ImportWorkItem = {
  title: string
  description?: string | null
  status?: string | null
  priority?: 'none' | 'low' | 'medium' | 'high' | 'urgent' | null
  typeKey?: string | null
  assigneeUserId?: string | null
  projectId?: string | null
  projectKey?: string | null
  goalId?: string | null
  /** Find-or-create a Goal by name in the target Project at commit. */
  goalName?: string | null
  estimate?: number | null
  dueDate?: number | null
  labels?: string[] | null
  externalRef?: string | null
  /** Linear source values retained for matching and subsequent import phases. */
  linear?: {
    teamKey: string | null
    sourceUrl?: string | null
    stateName: string | null
    projectId: string | null
    projectName: string | null
    milestoneId: string | null
    cycleNumber: string | null
    cycleName: string | null
    cycleStart: number | null
    cycleEnd: number | null
    parentRef: string | null
    relations?: Array<{ type: string; targetRef: string }>
    creator: string | null
    assignee: string | null
    creatorId?: string | null
    assigneeId?: string | null
    comments?: LinearComment[]
    attachments?: LinearAttachment[]
    createdAt: number | null
    startedAt: number | null
    completedAt: number | null
    canceledAt: number | null
  } | null
  githubIssueId?: string | null
  githubIssueNumber?: number | null
  githubIssueUrl?: string | null
  repositoryId?: string | null
  milestoneTitle?: string | null
  comments?: Array<{
    githubCommentId: string
    body: string
    authorGithubUserId?: string | null
    createdAt?: number | null
  }> | null
  /** GitHub account id and login are carried separately: only the id resolves a user. */
  /** Non-blocking per-row report entries. */
  warnings?: string[] | null
  unmappedAssignees?: Array<{
    githubUserId: string | null
    login: string | null
  }> | null
}

export type ImportTimeEntry = {
  userId: string
  projectId?: string | null
  projectKey?: string | null
  issueRef?: string | null
  startedAt?: number | null
  endedAt?: number | null
  durationMinutes?: number | null
  billable?: boolean | null
  note?: string | null
  externalRef?: string | null
}

export type ImportRowInput =
  | { kind: 'work-item'; workItem: ImportWorkItem }
  | { kind: 'time-entry'; timeEntry: ImportTimeEntry }

export type ImportBundle = {
  rows: ImportRowInput[]
}

export type ImportRowError = {
  rowIndex: number
  message: string
}

export type MapperResult = {
  bundle: ImportBundle
  rowErrors: ImportRowError[]
  unmappedFields: string[]
  notes: string[]
}

export const IMPORT_SOURCES = [
  'csv',
  'jira-csv',
  'jira-json',
  'linear-csv',
  'trello-json',
  'asana-csv',
  'zoho-csv',
  'github-issues',
  'linear-api',
] as const

export type ImportSource = (typeof IMPORT_SOURCES)[number]
