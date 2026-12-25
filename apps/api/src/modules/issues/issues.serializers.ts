import type { ClosedRun, DependencyOrderWarning } from '@876/projects/contracts'
import { formatBranchName } from '@876/projects/branch-name'
import type { ExternalTrackingReference } from '@876/projects/external-work-items'
import {
  fromDbUnixSeconds,
  nullableFromDbUnixSeconds,
} from '../../platform/timestamps.js'
import type { LabelRow, SerializedLabel } from '../labels/labels.serializers.js'
import { serializeLabel } from '../labels/labels.serializers.js'
import type { ShippedState } from '../releases/release-shipped.js'
import type { IssueClaimSummary } from '../issue-claims/issue-claim.reads.js'
import type {
  SerializedCustomFieldValue,
  SerializedGoal,
  SerializedWorkItemType,
  SerializedWorkflowState,
} from '../work-structure/index.js'

export type IssueRow = {
  externalWorkItems?: Array<{
    provider: string
    repositoryName: string | null
    externalNumber: number | null
    externalType: string | null
    externalState: string
    url: string
  }>
  id: string
  tenantId: string
  projectId: string | null
  teamId?: string | null
  number: number
  identifier: string
  title: string
  summary?: string | null
  description: string | null
  status: string
  workflowStateId: string | null
  typeKey: string
  workItemTypeId: string | null
  workKind?: string | null
  goalId: string | null
  taskListId?: string | null
  cycleId?: string | null
  releaseId?: string | null
  introducedInReleaseId?: string | null
  priority: string
  assigneeUserId: string | null
  creatorUserId: string | null
  parentIssueId: string | null
  estimate: number | null
  dueDate: bigint | number | null
  plannedStartDate?: bigint | number | null
  plannedFinishDate?: bigint | number | null
  plannedDurationMinutes?: number | null
  percentComplete?: number | null
  position: number
  revision?: number
  clientVisible: boolean
  startedAt: bigint | number | null
  completedAt: bigint | number | null
  canceledAt: bigint | number | null
  archivedAt?: bigint | number | null
  creatorActorType?: string
  creatorActorId?: string | null
  descriptionProvenance?: string | null
  deletedAt: bigint | number | null
  createdAt: bigint | number
  updatedAt: bigint | number
  project?: {
    key: string
  } | null
  labels?: Array<{
    label: LabelRow
  }>
  _count?: {
    comments?: number
    children?: number
  }
}

export type IssueEventRow = {
  id: string
  tenantId?: string
  issueId: string
  actorUserId: string | null
  actorType?: string
  actorId?: string | null
  type: string
  fromValue: string | null
  toValue: string | null
  metadata?: Record<string, unknown> | null
  createdAt: bigint | number
}

export type SerializedIssue = {
  /** Closing writes: the Runs that had nothing left to do and closed with it. */
  closedRuns?: ClosedRun[]
  /** Closing writes: the sessions that keep running on the Issue's Runs. */
  runningSessions?: {
    executionId: string
    runId: string
    role: string | null
    title: string | null
  }[]
  scheduleWarning?: 'dependency-date-conflict'
  /** Status writes that went against dependency order: the open predecessors by type. */
  dependencyWarning?: DependencyOrderWarning
  writingWarnings?: string[]
  /** Present on single-Issue reads: the branch name in the project's configured format. */
  branchName?: string
  /** Single-Issue reads: whether the work reached staging or production. */
  shipped?: ShippedState
  /** Single-Issue reads: live agent claims, so nobody starts the same work twice. */
  claims?: IssueClaimSummary[]
  externalWorkItems?: ExternalTrackingReference[]
  object: 'projects.issue'
  id: string
  tenantId: string
  projectId: string | null
  teamId?: string
  projectKey: string
  number: number
  identifier: string
  title: string
  summary: string | null
  description: string | null
  status: string
  typeKey: string
  workKind: string | null
  type: SerializedWorkItemType | null
  state: SerializedWorkflowState | null
  goal: SerializedGoal | null
  taskListId: string | null
  cycleId: string | null
  releaseId: string | null
  introducedInReleaseId: string | null
  customFields: SerializedCustomFieldValue[]
  priority: string
  assigneeUserId: string | null
  creatorUserId: string | null
  parentIssueId: string | null
  estimate: number | null
  dueDate: number | null
  plannedStartDate: number | null
  plannedFinishDate: number | null
  plannedDurationMinutes: number | null
  percentComplete: number | null
  blocked: boolean
  relationCount: number
  dependencyCount: number
  position: number
  revision: number
  labels: SerializedLabel[]
  commentCount: number
  subIssueCount: number
  startedAt: number | null
  completedAt: number | null
  canceledAt: number | null
  archivedAt: number | null
  creatorActorType: string
  creatorActorId: string | null
  descriptionProvenance: 'untrusted-external' | null
  createdAt: number
  updatedAt: number
}

export type SerializedIssueTombstone = {
  object: 'projects.issue'
  id: string
  deleted: true
}

export type SerializedIssueEvent = {
  object: 'projects.issue-event'
  id: string
  issueId: string
  actorUserId: string | null
  actorType?: string
  actorId?: string | null
  type: string
  fromValue: string | null
  toValue: string | null
  metadata?: Record<string, unknown> | null
  createdAt: number
}

export function serializeIssue(
  row: IssueRow,
  options?: {
    projectKey?: string
    labels?: LabelRow[] | SerializedLabel[]
    commentCount?: number
    subIssueCount?: number
    type?: SerializedWorkItemType | null
    state?: SerializedWorkflowState | null
    goal?: SerializedGoal | null
    customFields?: SerializedCustomFieldValue[]
    blocked?: boolean
    relationCount?: number
    dependencyCount?: number
    /** The project's branch format; when set, the Issue carries its branch name. */
    branchFormat?: string
  }
): SerializedIssue {
  const projectKey = options?.projectKey ?? row.project?.key ?? ''
  const labels = options?.labels
    ? options.labels.map((l) => ('object' in l ? l : serializeLabel(l)))
    : (row.labels?.map((il) => serializeLabel(il.label)) ?? [])
  const commentCount =
    options?.commentCount !== undefined
      ? options.commentCount
      : (row._count?.comments ?? 0)
  const subIssueCount =
    options?.subIssueCount !== undefined
      ? options.subIssueCount
      : (row._count?.children ?? 0)

  return {
    object: 'projects.issue',
    ...(options?.branchFormat !== undefined
      ? {
          branchName: formatBranchName({
            identifier: row.identifier,
            title: row.title,
            template: options.branchFormat,
          }),
        }
      : {}),
    ...(row.externalWorkItems
      ? {
          externalWorkItems: row.externalWorkItems.map((link) => ({
            provider: link.provider,
            repository: link.repositoryName,
            number: link.externalNumber,
            type: link.externalType,
            state: link.externalState,
            url: link.url,
          })),
        }
      : {}),
    id: row.id,
    tenantId: row.tenantId,
    projectId: row.projectId,
    ...(row.teamId ? { teamId: row.teamId } : {}),
    projectKey,
    number: row.number,
    identifier: row.identifier,
    title: row.title,
    summary: row.summary ?? null,
    description: row.description,
    status: row.status,
    typeKey: row.typeKey,
    workKind: row.workKind ?? null,
    type: options?.type ?? null,
    state: options?.state ?? null,
    goal: options?.goal ?? null,
    taskListId: row.taskListId ?? null,
    cycleId: row.cycleId ?? null,
    releaseId: row.releaseId ?? null,
    introducedInReleaseId: row.introducedInReleaseId ?? null,
    customFields: options?.customFields ?? [],
    priority: row.priority,
    assigneeUserId: row.assigneeUserId,
    creatorUserId: row.creatorUserId,
    parentIssueId: row.parentIssueId,
    estimate: row.estimate,
    dueDate: nullableFromDbUnixSeconds(row.dueDate),
    plannedStartDate: nullableFromDbUnixSeconds(row.plannedStartDate),
    plannedFinishDate: nullableFromDbUnixSeconds(row.plannedFinishDate),
    plannedDurationMinutes: row.plannedDurationMinutes ?? null,
    percentComplete: row.percentComplete ?? null,
    blocked: options?.blocked ?? false,
    relationCount: options?.relationCount ?? 0,
    dependencyCount: options?.dependencyCount ?? 0,
    position: row.position,
    revision: row.revision ?? 0,
    labels,
    commentCount,
    subIssueCount,
    startedAt: nullableFromDbUnixSeconds(row.startedAt),
    completedAt: nullableFromDbUnixSeconds(row.completedAt),
    canceledAt: nullableFromDbUnixSeconds(row.canceledAt),
    archivedAt: nullableFromDbUnixSeconds(row.archivedAt),
    creatorActorType:
      row.creatorActorType ?? (row.creatorUserId ? 'user' : 'system'),
    creatorActorId: row.creatorActorId ?? row.creatorUserId,
    descriptionProvenance:
      row.descriptionProvenance === 'untrusted-external'
        ? 'untrusted-external'
        : null,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

export function serializeIssueEvent(row: IssueEventRow): SerializedIssueEvent {
  return {
    object: 'projects.issue-event',
    id: row.id,
    issueId: row.issueId,
    actorUserId:
      !row.actorType || row.actorType === 'user' ? row.actorUserId : null,
    actorType: row.actorType ?? (row.actorUserId ? 'user' : 'system'),
    actorId: row.actorId ?? row.actorUserId,
    type: row.type,
    fromValue: row.fromValue,
    toValue: row.toValue,
    ...(row.metadata ? { metadata: row.metadata } : {}),
    createdAt: fromDbUnixSeconds(row.createdAt),
  }
}
