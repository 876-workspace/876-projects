import { getPostDisplayTitle } from '@876/projects/post-display-title'
import { formatCompletenessMessage } from '@876/projects/guidance'
import {
  CLIENT_OUTDATED_ERROR_CODE,
  MCP_OUTDATED_CAUSE,
  MCP_UPDATE_INSTRUCTION,
} from '@876/projects/client-compat'
import type { CallToolResult } from '@modelcontextprotocol/server'
import type {
  CompletionBlocker,
  DependencyOrderWarning,
} from '@876/projects/contracts'
import { planImportResultSchema } from '@876/projects'
import {
  releaseReadinessSchema,
  releaseImpactSchema,
  coordinatedGoalSchema,
  releaseCompareSchema,
  shippedReportSchema,
} from '@876/projects/contracts'
import { z } from 'zod'

import type {
  AcceptanceCriterion,
  AcceptanceCriterionList,
  Execution,
  ExecutionReport,
  ExecutionReportSummary,
  ExecutionReportSummaryList,
  BudgetVarianceReport,
  Comment,
  CustomModule,
  CustomRecord,
  Cycle,
  HealthReport,
  Brief,
  BriefList,
  Decision,
  DecisionList,
  DecisionReference,
  DecisionHistory,
  DecisionImpact,
  Run,
  RunListItem,
  RunStep,
  RunStepList,
  Issue,
  IssueDeliveryProjection,
  IssueEventList,
  IssueList,
  Label,
  LabelList,
  Project,
  ProjectOverview,
  ProjectList,
  ProjectTemplate,
  RecordAttachment,
  Repository,
  RepositoryList,
  TaskList,
  Tenant,
  TimeEntry,
  TimeReport,
  Verification,
  TimeSummary,
  WorkloadReport,
  DeliveryReport,
  WorkReport,
  WorkflowStateList,
  WorkItemTypeList,
  Release,
  ReleaseDetail,
  ReleaseNotesContext,
  ReleaseWithNotesWarnings,
  ReleaseUnitList,
  ReleaseUnitStatus,
  ChangeEntry,
  Deployment,
  RollbackResult,
} from '@876/projects/contracts'

type ReleaseReadiness = z.infer<typeof releaseReadinessSchema>
type ReleaseImpact = z.infer<typeof releaseImpactSchema>
type CoordinatedGoal = z.infer<typeof coordinatedGoalSchema>
type ReleaseCompare = z.infer<typeof releaseCompareSchema>
type ShippedReport = z.infer<typeof shippedReportSchema>
import {
  delimitUntrustedExternal,
  formatAttachmentSize,
} from '@876/projects/agent-brief'
import type {
  ActivityFeed,
  ActivityItem,
  Discussion,
  DiscussionPost,
} from '@876/projects'
import type { GoalDetail } from '@876/projects/contracts'

/**
 * The MCP SDK owns this contract, so it is aliased rather than restated.
 */
export type ToolResult = CallToolResult

export function withToolErrorBoundary<Args, Rest extends unknown[] = unknown[]>(
  handler: (args: Args, ...rest: Rest) => Promise<ToolResult>
): (args: Args, ...rest: Rest) => Promise<ToolResult> {
  return async (args, ...rest) => {
    try {
      return await handler(args, ...rest)
    } catch (error) {
      if (error instanceof z.ZodError) {
        return toolError(
          CLIENT_OUTDATED_ERROR_CODE,
          `${MCP_OUTDATED_CAUSE} ${MCP_UPDATE_INSTRUCTION}`
        )
      }
      return toolError(
        'internal/tool-error',
        error instanceof Error ? error.message : String(error)
      )
    }
  }
}

export function formatDate(
  unixSeconds: number | null | undefined
): string | null {
  if (unixSeconds === null || unixSeconds === undefined) return null
  const date = new Date(unixSeconds * 1000)
  return date.toISOString().split('T')[0] ?? null
}

export function formatIssueLine(issue: Issue): string {
  const parts = [
    issue.identifier.padEnd(11),
    issue.status.padEnd(12),
    issue.priority.padEnd(8),
    issue.title,
  ]
  if (issue.assigneeUserId) {
    parts.push(`  @${issue.assigneeUserId}`)
  }
  if (issue.labels && issue.labels.length > 0) {
    parts.push(`  ${issue.labels.map((l) => `#${l.name}`).join(' ')}`)
  }
  return parts.join(' ')
}

export function formatIssueList(list: IssueList): string {
  if (list.data.length === 0) {
    return list.total_count
      ? '0 issues on this page of ' + list.total_count + ' matches.'
      : '0 issues found.'
  }
  const count = list.data.length
  const countLabel = `${count} issue${count === 1 ? '' : 's'}`
  const moreLabel = list.has_more
    ? ' (more available — raise limit or narrow the filter)'
    : ''
  const total =
    list.total_count == null ? '' : ' of ' + list.total_count + ' matches'
  const header = `${countLabel}${total}${moreLabel}:`
  const lines = list.data.map(formatIssueLine)
  return [header, ...lines].join('\n')
}

export function formatIssue(issue: Issue): string {
  const lines: string[] = [
    issue.descriptionProvenance === 'untrusted-external'
      ? `${issue.identifier}: ${delimitUntrustedExternal(issue.title)}`
      : `${issue.identifier}: ${issue.title}`,
    `Status: ${issue.status}`,
    `Priority: ${issue.priority}`,
    `Project: ${issue.projectKey}`,
  ]
  if (issue.shipped) {
    // Labels from guidance/ui-copy.md (Issue and Triage pill).
    lines.push(
      `Release: ${
        issue.shipped.state === 'shipped'
          ? `Shipped in ${issue.shipped.unit} ${issue.shipped.version}`
          : issue.shipped.state === 'staging'
            ? 'In staging'
            : 'Waiting for release'
      }`
    )
  }
  if (issue.assigneeUserId) {
    lines.push(`Assignee: @${issue.assigneeUserId}`)
  }
  if (issue.creatorUserId) {
    lines.push(`Creator: @${issue.creatorUserId}`)
  }
  if (issue.parentIssueId) {
    lines.push(`Parent: ${issue.parentIssueId}`)
  }
  if (issue.workKind) {
    lines.push(`Work kind: ${issue.workKind}`)
  }
  if (issue.labels && issue.labels.length > 0) {
    lines.push(`Labels: ${issue.labels.map((l) => l.name).join(', ')}`)
  }
  if (issue.estimate !== null && issue.estimate !== undefined) {
    lines.push(`Estimate: ${issue.estimate}`)
  }
  if (issue.dueDate !== null && issue.dueDate !== undefined) {
    const formatted = formatDate(issue.dueDate)
    if (formatted) lines.push(`Due Date: ${formatted}`)
  }
  if (issue.createdAt !== null && issue.createdAt !== undefined) {
    const formatted = formatDate(issue.createdAt)
    if (formatted) lines.push(`Created: ${formatted}`)
  }
  if (issue.updatedAt !== null && issue.updatedAt !== undefined) {
    const formatted = formatDate(issue.updatedAt)
    if (formatted) lines.push(`Updated: ${formatted}`)
  }
  if (issue.description) {
    const isUntrusted = issue.descriptionProvenance === 'untrusted-external'
    const desc = isUntrusted
      ? delimitUntrustedExternal(issue.description)
      : issue.description
    lines.push(`\nDescription:\n${desc}`)
  }
  lines.push(`Comments: ${issue.commentCount}`)
  if (issue.runningSessions?.length)
    lines.push(
      `Still running, not ended by this change: ${issue.runningSessions
        .map(
          (session) =>
            `${session.executionId}${session.role ? ` (${session.role})` : ''}`
        )
        .join(', ')}`
    )
  if (issue.closedRuns?.length)
    lines.push(
      `Closed Runs: ${issue.closedRuns
        .map((run) => `${run.id} (${run.result})`)
        .join(', ')}`
    )
  if (issue.dependencyWarning)
    lines.push(`\n${formatDependencyWarning(issue.dependencyWarning)}`)
  return lines.join('\n')
}

/**
 * The open predecessors a status change skipped past. Predecessor titles are
 * left out because they can hold text from outside the workspace.
 */
export function formatDependencyWarning(
  warning: DependencyOrderWarning
): string {
  const lines = [
    warning.transition === 'start'
      ? 'Dependency warning: started before its predecessors allow.'
      : 'Dependency warning: completed before its predecessors allow.',
  ]
  for (const [type, predecessors] of Object.entries(warning.predecessorsByType))
    for (const predecessor of predecessors ?? [])
      lines.push(
        `  ${type}: ${predecessor.identifier} (${predecessor.status}, waiting for it to ${predecessor.waitingFor}${
          predecessor.waitingFor === 'finish' &&
          predecessor.satisfiedWhen !== 'completed'
            ? `: ${predecessor.satisfiedWhen}`
            : ''
        })`
      )
  return lines.join('\n')
}

const ratioText = (ratio: number | null) =>
  ratio === null ? 'no data' : `${Math.round(ratio * 100)}%`

export function formatProjectOverview(overview: ProjectOverview): string {
  const { project, progress, totals } = overview
  const { work, runs, verification, documentation } = progress
  const lines = [
    formatProject(project),
    `Revision: ${project.revision}`,
    `Priority: ${project.priority}`,
    `Work: ${work.completed}/${work.total} done (${ratioText(work.countRatio)}); ${work.started} started, ${work.notStarted} not started, ${work.canceled} canceled (excluded)`,
    `Runs: ${runs.active} active, ${runs.completed} completed, ${runs.failed} failed`,
    `Verification: ${verification.verified} verified, ${verification.pending} pending, ${verification.failed} failed`,
    `Documentation: ${documentation.current} current, ${documentation.pending} pending`,
    `Teams: ${overview.teams.map((team) => `${team.key}${team.role === 'lead' ? ' (lead)' : ''}`).join(', ') || 'none'}${totals.teams > overview.teams.length ? ` (+${totals.teams - overview.teams.length} more)` : ''}`,
    `Labels: ${overview.labels.map((label) => label.name).join(', ') || 'none'}`,
    `Initiatives: ${overview.initiatives.map((entry) => `${entry.name} [${entry.status}/${entry.health}]`).join(', ') || 'none'}${overview.totals.initiatives > overview.initiatives.length ? ` (+${overview.totals.initiatives - overview.initiatives.length} more)` : ''}`,
  ]
  if (overview.recentActivity.length > 0) {
    lines.push('Recent activity:')
    for (const event of overview.recentActivity)
      lines.push(`  ${event.eventType} (${event.actorType})`)
  }
  return lines.join('\n')
}

export function formatProject(project: Project): string {
  const lines: string[] = [
    `${project.key}: ${project.name}`,
    `ID: ${project.id}`,
    `Status: ${project.status}`,
    `Health: ${project.health}`,
    `Revision: ${project.revision}`,
    ...(project.archivedAt === null ? [] : ['Archived: yes']),
  ]
  if (project.leadUserId) {
    lines.push(`Lead: @${project.leadUserId}`)
  }
  if (project.startDate !== null && project.startDate !== undefined) {
    const formatted = formatDate(project.startDate)
    if (formatted) lines.push(`Start Date: ${formatted}`)
  }
  if (project.targetDate !== null && project.targetDate !== undefined) {
    const formatted = formatDate(project.targetDate)
    if (formatted) lines.push(`Target Date: ${formatted}`)
  }
  if (project.description) {
    lines.push(`\nDescription:\n${project.description}`)
  }
  lines.push(`Members: ${project.memberCount}`)
  lines.push(`Next Issue Number: ${project.nextIssueNumber}`)
  if (project.createdAt !== null && project.createdAt !== undefined) {
    const formatted = formatDate(project.createdAt)
    if (formatted) lines.push(`Created: ${formatted}`)
  }
  if (project.updatedAt !== null && project.updatedAt !== undefined) {
    const formatted = formatDate(project.updatedAt)
    if (formatted) lines.push(`Updated: ${formatted}`)
  }
  return lines.join('\n')
}

export function formatProjectList(list: ProjectList): string {
  if (list.data.length === 0) {
    return '0 projects found.'
  }
  const count = list.data.length
  const countLabel = `${count} project${count === 1 ? '' : 's'}`
  const moreLabel = list.has_more
    ? ' (more available — raise limit or narrow the filter)'
    : ''
  const header = `${countLabel}${moreLabel}:`
  const lines = list.data.map((p) => {
    const parts = [
      p.key.padEnd(8),
      p.status.padEnd(10),
      p.health.padEnd(10),
      p.name,
    ]
    if (p.leadUserId) parts.push(`  @${p.leadUserId}`)
    if (p.targetDate !== null && p.targetDate !== undefined) {
      const formatted = formatDate(p.targetDate)
      if (formatted) parts.push(`  target:${formatted}`)
    }
    return parts.join(' ')
  })
  return [header, ...lines].join('\n')
}

export function formatWorkspace(
  tenant: Tenant,
  projectEntries: Array<{ project: Project; openIssueCount: number }>
): string {
  const lines: string[] = [
    `Tenant: ${tenant.organizationId} (ID: ${tenant.id})`,
    `Triage Project: ${tenant.triageProjectId ?? 'none'}`,
    `\nProjects (${projectEntries.length}):`,
  ]
  if (projectEntries.length === 0) {
    lines.push('  No projects found.')
  } else {
    for (const { project, openIssueCount } of projectEntries) {
      const parts = [
        project.key.padEnd(8),
        `status:${project.status.padEnd(10)}`,
        `health:${project.health.padEnd(10)}`,
        `open-issues:${openIssueCount}`,
        project.name,
        `id:${project.id}`,
      ]
      if (project.leadUserId) parts.push(`lead:@${project.leadUserId}`)
      if (project.targetDate !== null && project.targetDate !== undefined) {
        const formatted = formatDate(project.targetDate)
        if (formatted) parts.push(`target:${formatted}`)
      }
      lines.push(`  ${parts.join('  ')}`)
    }
  }
  return lines.join('\n')
}

export function formatComment(comment: Comment): string {
  const dateStr = formatDate(comment.createdAt)
  const authorStr = comment.authorUserId ? ` by @${comment.authorUserId}` : ''
  const isUntrusted = comment.actorType === 'untrusted-external'
  const body = isUntrusted
    ? delimitUntrustedExternal(comment.body)
    : comment.body
  return `Comment on ${comment.issueId} (${dateStr}${authorStr}):\n${body}`
}

export function formatComments(comments: readonly Comment[]): string {
  if (comments.length === 0) return '0 comments recorded.'
  return ['Comments:', ...comments.map(formatComment)].join('\n\n')
}

export function formatDiscussion(discussion: Discussion): string {
  const flags = [
    discussion.pinned ? 'pinned' : null,
    discussion.locked ? 'locked' : null,
  ].filter((flag): flag is string => flag !== null)
  const lines = [
    `${discussion.id} — ${getPostDisplayTitle(discussion)}`,
    `Replies: ${discussion.postCount}${flags.length > 0 ? ` (${flags.join(', ')})` : ''}`,
  ]
  if (discussion.actor?.kind === 'agent')
    lines.push(
      `Author: ${discussion.actor.label ?? discussion.actor.agentIdentityId ?? 'AI agent'} (Owner: @${discussion.actor.ownerUserId ?? 'unknown'})`
    )
  else if (discussion.authorUserId)
    lines.push(`Author: @${discussion.authorUserId}`)
  const createdDate = formatDate(discussion.createdAt)
  if (createdDate) lines.push(`Created: ${createdDate}`)
  lines.push(`\n${discussion.body}`)
  return lines.join('\n')
}

export function formatDiscussionList(
  discussions: readonly Discussion[]
): string {
  if (discussions.length === 0) return '0 posts found.'
  const header = `${discussions.length} post${discussions.length === 1 ? '' : 's'}:`
  const lines = discussions.map((discussion) => {
    const flags = [
      discussion.pinned ? 'pinned' : null,
      discussion.locked ? 'locked' : null,
    ].filter((flag): flag is string => flag !== null)
    const suffix = flags.length > 0 ? ` [${flags.join(', ')}]` : ''
    return `${discussion.id} — ${getPostDisplayTitle(discussion)} (${discussion.postCount} ${discussion.postCount === 1 ? 'reply' : 'replies'})${suffix}`
  })
  return [header, ...lines].join('\n')
}

export function formatDiscussionPost(post: DiscussionPost): string {
  const dateStr = formatDate(post.createdAt)
  const authorStr =
    post.actor?.kind === 'agent'
      ? ` by ${post.actor.label ?? 'AI agent'} (Owner: @${post.actor.ownerUserId ?? 'unknown'})`
      : post.authorUserId
        ? ` by @${post.authorUserId}`
        : ''
  return `Reply on ${post.discussionId} (${dateStr}${authorStr}):\n${post.body}`
}

export function formatDiscussionPosts(
  posts: readonly DiscussionPost[]
): string {
  if (posts.length === 0) return '0 replies recorded.'
  return ['Replies:', ...posts.map(formatDiscussionPost)].join('\n\n')
}

export function formatRecordAttachment(attachment: RecordAttachment): string {
  const marker =
    attachment.inspectability === 'inspectable'
      ? ''
      : ` [${attachment.inspectability}]`
  return `- ${attachment.name} — ${attachment.contentType}, ${formatAttachmentSize(attachment.sizeBytes)}${marker} — file \`${attachment.fileId}\``
}

export function formatRecordAttachmentList(input: {
  attachments: readonly RecordAttachment[]
  commentAttachments: ReadonlyArray<{
    commentId: string
    attachments: readonly RecordAttachment[]
  }>
  unavailableCount: number
}): string {
  const lines: string[] = []
  const rows = input.attachments.map(formatRecordAttachment)
  for (const group of input.commentAttachments) {
    for (const attachment of group.attachments) {
      rows.push(
        `- [${group.commentId}] ${attachment.name} — ${attachment.contentType}, ${formatAttachmentSize(attachment.sizeBytes)} — file \`${attachment.fileId}\``
      )
    }
  }
  if (rows.length === 0) lines.push('0 attachments recorded.')
  else lines.push('Attachments:', ...rows)
  if (input.unavailableCount > 0)
    lines.push(
      `${input.unavailableCount} attachment${input.unavailableCount === 1 ? '' : 's'} unavailable.`
    )
  lines.push(
    'Fetch bytes on demand with `projects_read resource record_attachment action get`; a file name is never inspected content.'
  )
  return lines.join('\n')
}

export function formatIssueEventList(list: IssueEventList): string {
  if (list.data.length === 0) {
    return '0 events recorded.'
  }
  const count = list.data.length
  const header = `${count} event${count === 1 ? '' : 's'}:`
  const lines = list.data.map((event) => {
    const dateStr = formatDate(event.createdAt)
    const actorStr = event.actorUserId ? ` by @${event.actorUserId}` : ''
    const changeStr =
      event.fromValue || event.toValue
        ? `: ${event.fromValue ?? 'none'} -> ${event.toValue ?? 'none'}`
        : ''
    return `[${dateStr}] ${event.type}${actorStr}${changeStr}`
  })
  return [header, ...lines].join('\n')
}

export function formatLabelList(list: LabelList): string {
  if (list.data.length === 0) {
    return '0 labels configured.'
  }
  const count = list.data.length
  const header = `${count} label${count === 1 ? '' : 's'}:`
  const line = (label: Label, indent: string) => {
    const desc = label.description ? ` - ${label.description}` : ''
    const kind = label.isGroup ? ' [group]' : ''
    return `${indent}${label.name.padEnd(20)} ${label.color}${kind}${desc}`
  }
  const ids = new Set(list.data.map((label) => label.id))
  const lines: string[] = []
  for (const label of list.data) {
    if (label.parentId && ids.has(label.parentId)) continue
    lines.push(line(label, ''))
    if (label.isGroup)
      for (const child of list.data)
        if (child.parentId === label.id) lines.push(line(child, '  '))
  }
  return [header, ...lines].join('\n')
}

export function formatLabel(label: Label): string {
  const desc = label.description ? `\nDescription: ${label.description}` : ''
  return `Label: ${label.name} (${label.color})${desc}`
}

export function formatWorkItemTypeList(list: WorkItemTypeList): string {
  if (list.data.length === 0) return '0 work item types configured.'
  const count = list.data.length
  const header = `${count} work item type${count === 1 ? '' : 's'}:`
  const lines = list.data.map(
    (type) =>
      `${type.key.padEnd(20)} ${type.name}${type.isDefault ? ' (default)' : ''}`
  )
  return [header, ...lines].join('\n')
}

export function formatWorkflowStateList(list: WorkflowStateList): string {
  if (list.data.length === 0) return '0 workflow states configured.'
  const count = list.data.length
  const header = `${count} workflow state${count === 1 ? '' : 's'}:`
  const lines = list.data.map(
    (state) =>
      `${state.key.padEnd(20)} ${state.name} (${state.category})${state.isDefault ? ' (default)' : ''}`
  )
  return [header, ...lines].join('\n')
}

export function formatGoal(goal: GoalDetail): string {
  const lines: string[] = [
    `${goal.key}: ${goal.name}`,
    `Status: ${goal.status}`,
  ]
  if (goal.parentGoalId) lines.push(`Parent Goal: ${goal.parentGoalId}`)
  if (goal.description) {
    lines.push(`\nDescription:\n${goal.description}`)
  }
  const targetDate = formatDate(goal.targetDate)
  if (targetDate) lines.push(`Target Date: ${targetDate}`)
  const startDate = formatDate(goal.startDate)
  if (startDate) lines.push(`Start Date: ${startDate}`)
  if (goal.ownerUserId) lines.push(`Owner: @${goal.ownerUserId}`)
  return lines.join('\n')
}

export function formatGoalList(goals: readonly GoalDetail[]): string {
  if (goals.length === 0) return '0 goals found.'
  const header = `${goals.length} goal${goals.length === 1 ? '' : 's'}:`
  const lines = goals.map((goal) => {
    const targetDate = formatDate(goal.targetDate)
    return `${goal.key.padEnd(20)} ${goal.status.padEnd(10)} ${goal.name}${targetDate ? `  target:${targetDate}` : ''}`
  })
  return [header, ...lines].join('\n')
}

export function formatCycle(cycle: Cycle): string {
  const lines: string[] = [
    `${cycle.name} (#${cycle.number})`,
    `Status: ${cycle.status}`,
  ]
  const startsAt = formatDate(cycle.startsAt)
  if (startsAt) lines.push(`Starts: ${startsAt}`)
  const endsAt = formatDate(cycle.endsAt)
  if (endsAt) lines.push(`Ends: ${endsAt}`)
  if (cycle.focus) lines.push(`\nFocus:\n${cycle.focus}`)
  if (cycle.description) lines.push(`\nDescription:\n${cycle.description}`)
  lines.push(
    `Progress: ${cycle.progress.completed}/${cycle.progress.total} items (${cycle.progress.completedEstimatePoints}/${cycle.progress.estimatePoints} pts)`
  )
  return lines.join('\n')
}

export function formatCycleList(cycles: readonly Cycle[]): string {
  if (cycles.length === 0) return '0 cycles found.'
  const header = `${cycles.length} cycle${cycles.length === 1 ? '' : 's'}:`
  const lines = cycles.map((cycle) => {
    const endsAt = formatDate(cycle.endsAt)
    return `${cycle.name.padEnd(24)} ${cycle.status.padEnd(10)} #${cycle.number}${endsAt ? `  ends:${endsAt}` : ''}`
  })
  return [header, ...lines].join('\n')
}

export function formatTaskList(taskList: TaskList): string {
  const lines: string[] = [
    taskList.name,
    `Progress: ${taskList.progress.completed}/${taskList.progress.total}`,
  ]
  if (taskList.description)
    lines.push(`\nDescription:\n${taskList.description}`)
  if (taskList.ownerUserId) lines.push(`Owner: @${taskList.ownerUserId}`)
  const targetDate = formatDate(taskList.targetDate)
  if (targetDate) lines.push(`Target Date: ${targetDate}`)
  return lines.join('\n')
}

export function formatTaskListList(taskLists: readonly TaskList[]): string {
  if (taskLists.length === 0) return '0 task lists found.'
  const header = `${taskLists.length} task list${taskLists.length === 1 ? '' : 's'}:`
  const lines = taskLists.map(
    (taskList) =>
      `${taskList.name.padEnd(28)} ${taskList.progress.completed}/${taskList.progress.total} items`
  )
  return [header, ...lines].join('\n')
}

export function formatTimeEntry(entry: TimeEntry): string {
  const parts = [`Time entry ${entry.id}`, `Project: ${entry.projectId}`]
  if (entry.issueId) parts.push(`Issue: ${entry.issueId}`)
  parts.push(`User: @${entry.userId}`)
  const started = formatDate(entry.startedAt)
  if (started) parts.push(`Started: ${started}`)
  if (entry.durationMinutes !== null && entry.durationMinutes !== undefined) {
    parts.push(`Duration: ${entry.durationMinutes}m`)
  }
  parts.push(`Billable: ${entry.billable ? 'yes' : 'no'}`)
  parts.push(`Approval: ${entry.approvalStatus}`)
  if (entry.note) parts.push(`\nNote:\n${entry.note}`)
  return parts.join('\n')
}

export function formatTimeEntryList(entries: readonly TimeEntry[]): string {
  if (entries.length === 0) return '0 time entries found.'
  const header = `${entries.length} time entr${entries.length === 1 ? 'y' : 'ies'}:`
  const lines = entries.map((entry) => {
    const started = formatDate(entry.startedAt)
    const duration =
      entry.durationMinutes !== null && entry.durationMinutes !== undefined
        ? ` ${entry.durationMinutes}m`
        : ''
    return `${entry.id.padEnd(16)} @${entry.userId.padEnd(16)} ${entry.projectId}${duration}${started ? `  ${started}` : ''}`
  })
  return [header, ...lines].join('\n')
}

export function formatTimeSummary(summary: TimeSummary): string {
  const lines: string[] = [`Time summary by ${summary.groupBy}:`]
  if (summary.groups.length === 0) {
    lines.push('  No time recorded.')
  } else {
    for (const group of summary.groups) {
      lines.push(
        `  ${(group.key ?? 'unassigned').padEnd(20)} ${group.totalMinutes}m (${group.entryCount} entries)`
      )
    }
  }
  lines.push(
    `Total: ${summary.totals.totalMinutes}m across ${summary.totals.entryCount} entries`
  )
  return lines.join('\n')
}

export function formatWorkReport(report: WorkReport): string {
  const lines: string[] = [
    `Work report: ${report.total} items (${report.overdue} overdue)`,
  ]
  if (report.byState.length > 0) {
    lines.push('By state:')
    for (const row of report.byState)
      lines.push(`  ${row.key.padEnd(20)} ${row.count}`)
  }
  if (report.byType.length > 0) {
    lines.push('By type:')
    for (const row of report.byType)
      lines.push(`  ${row.key.padEnd(20)} ${row.count}`)
  }
  if (report.byAssignee.length > 0) {
    lines.push('By assignee:')
    for (const row of report.byAssignee)
      lines.push(`  ${(row.key || 'unassigned').padEnd(20)} ${row.count}`)
  }
  return lines.join('\n')
}

export function formatHealthReport(report: HealthReport): string {
  if (report.data.length === 0) return '0 projects in the health report.'
  const header = `${report.data.length} project${report.data.length === 1 ? '' : 's'}:`
  const lines = report.data.map(
    (row) =>
      `${row.name.padEnd(24)} ${row.health.padEnd(10)} open:${row.openItems} overdue:${row.overdue}`
  )
  return [header, ...lines].join('\n')
}

export function formatTimeReport(report: TimeReport): string {
  const lines: string[] = [`Time report by ${report.groupBy}:`]
  if (report.data.length === 0) {
    lines.push('  No time recorded.')
  } else {
    for (const row of report.data) {
      lines.push(
        `  ${row.key.padEnd(20)} billable:${row.billableMinutes}m non-billable:${row.nonBillableMinutes}m`
      )
    }
  }
  return lines.join('\n')
}

export function formatBudgetVarianceReport(
  report: BudgetVarianceReport
): string {
  if (report.data.length === 0)
    return '0 projects in the budget variance report.'
  const header = `${report.data.length} project${report.data.length === 1 ? '' : 's'}:`
  const lines = report.data.map(
    (row) => `${row.name.padEnd(24)} actual:${row.actualMinutes}m`
  )
  return [header, ...lines].join('\n')
}

export function formatWorkloadReport(report: WorkloadReport): string {
  if (report.data.length === 0) return '0 members in the workload report.'
  const header = `${report.data.length} member${report.data.length === 1 ? '' : 's'}:`
  const lines = report.data.map(
    (row) =>
      `@${row.userId.padEnd(18)} open:${row.assignedOpenItems} logged:${row.loggedMinutes}m planned:${row.plannedMinutes === null ? 'unavailable' : `${row.plannedMinutes}m`}`
  )
  return [header, ...lines].join('\n')
}

export function formatProjectTemplate(template: ProjectTemplate): string {
  const lines: string[] = [
    `${template.key}: ${template.name}`,
    `Version: ${template.currentVersion}`,
  ]
  if (template.description)
    lines.push(`\nDescription:\n${template.description}`)
  lines.push(
    `Counts: ${template.counts.goals} goals, ${template.counts.taskLists} task lists, ${template.counts.workItems} work items`
  )
  return lines.join('\n')
}

export function formatProjectTemplateList(
  templates: readonly ProjectTemplate[]
): string {
  if (templates.length === 0) return '0 templates found.'
  const header = `${templates.length} template${templates.length === 1 ? '' : 's'}:`
  const lines = templates.map(
    (template) =>
      `${template.key.padEnd(20)} v${template.currentVersion}  ${template.name}`
  )
  return [header, ...lines].join('\n')
}

export function formatCustomModuleList(
  modules: readonly CustomModule[]
): string {
  if (modules.length === 0) return '0 custom modules configured.'
  const header = `${modules.length} custom module${modules.length === 1 ? '' : 's'}:`
  const lines = modules.map(
    (module) => `${module.key.padEnd(20)} ${module.pluralName}`
  )
  return [header, ...lines].join('\n')
}

export function formatCustomRecord(record: CustomRecord): string {
  const lines: string[] = [`${record.title}`, `Status: ${record.statusKey}`]
  const fieldKeys = Object.keys(record.fields)
  if (fieldKeys.length > 0) {
    lines.push(`Fields: ${fieldKeys.length}`)
  }
  return lines.join('\n')
}

export function formatCustomRecordList(
  records: readonly CustomRecord[]
): string {
  if (records.length === 0) return '0 records found.'
  const header = `${records.length} record${records.length === 1 ? '' : 's'}:`
  const lines = records.map(
    (record) =>
      `${record.id.padEnd(16)} ${record.statusKey.padEnd(14)} ${record.title}`
  )
  return [header, ...lines].join('\n')
}

export function formatActivityFeed(feed: ActivityFeed): string {
  if (feed.items.length === 0) return '0 activity items recorded.'
  const header = `${feed.items.length} activit${feed.items.length === 1 ? 'y item' : 'y items'}:`
  const lines = feed.items.map((item: ActivityItem) => formatActivityItem(item))
  return [header, ...lines].join('\n')
}

export function formatActivityItem(item: ActivityItem): string {
  const dateStr = formatDate(item.createdAt)
  const actorStr = item.actorUserId ? ` by @${item.actorUserId}` : ''
  const changeStr =
    item.fromValue || item.toValue
      ? `: ${item.fromValue ?? 'none'} -> ${item.toValue ?? 'none'}`
      : ''
  return `[${dateStr}] ${item.type}${actorStr}${changeStr}`
}

export function toolSuccess<T>(
  text: string,
  structuredContent: T
): CallToolResult {
  return {
    content: [{ type: 'text', text }],
    structuredContent,
  }
}

/** Append structured `param`, `description`, and validation `details.issues` missing from `message`. */
export function appendErrorDetails(
  message: string,
  error: {
    param?: unknown
    description?: unknown
    details?: unknown
  },
  separator = '\n'
): string {
  const param = typeof error.param === 'string' ? error.param.trim() : ''
  const description =
    typeof error.description === 'string' ? error.description.trim() : ''
  const showParam = Boolean(param) && !message.includes(param)
  const showDescription = Boolean(description) && !message.includes(description)
  const parts: string[] = []
  if (showParam && showDescription) {
    parts.push(`Field: ${param} — ${description}`)
  } else if (showParam) {
    parts.push(`Field: ${param}`)
  } else if (showDescription) {
    parts.push(description)
  }
  const issues =
    error.details &&
    typeof error.details === 'object' &&
    'issues' in error.details &&
    Array.isArray((error.details as { issues?: unknown }).issues)
      ? (error.details as { issues: unknown[] }).issues
      : []
  for (const issue of issues.slice(0, 3)) {
    if (!issue || typeof issue !== 'object') continue
    const path =
      'param' in issue && typeof issue.param === 'string'
        ? issue.param.trim()
        : 'path' in issue && typeof issue.path === 'string'
          ? issue.path.trim()
          : ''
    const issueMessage =
      'message' in issue && typeof issue.message === 'string'
        ? issue.message.trim()
        : ''
    if (!issueMessage) continue
    if (
      path === param &&
      (issueMessage === description || message.includes(issueMessage))
    ) {
      continue
    }
    const line = path ? `${path}: ${issueMessage}` : issueMessage
    if (!message.includes(line) && !parts.some((p) => p.includes(line))) {
      parts.push(line)
    }
  }
  return parts.length > 0
    ? `${message}${separator}${parts.join(separator)}`
    : message
}

let identityNote: string | undefined
/** Set once at startup when the MCP login has no user; see `missingUserNote`. */
export function setIdentityNote(note: string | undefined) {
  identityNote = note
}
/** The note, for text that explains an empty or hidden result. */
export const getIdentityNote = () => identityNote
const identityBlind = (code: string) =>
  code.endsWith('/not-found') ||
  code === 'projects/forbidden' ||
  code === 'projects/unauthorized'

export function toolError(
  error:
    | {
        code: string
        message: string
        param?: string
        details?: unknown
        description?: string
        blockers?: CompletionBlocker[]
        nextAction?: string
        retryable?: boolean
        blocking?: boolean
      }
    | string,
  message?: string
): CallToolResult {
  const rawCode = typeof error === 'string' ? error : error.code
  const baseDetail =
    typeof error === 'string' ? (message ?? error) : error.message
  const detail =
    identityNote && identityBlind(rawCode)
      ? `${baseDetail} ${identityNote}`
      : baseDetail
  const isUnexpected = rawCode === 'internal/tool-error'
  const isInvalidResponse = rawCode === 'projects/invalid-response'
  const isClientOutdated =
    rawCode === CLIENT_OUTDATED_ERROR_CODE || isInvalidResponse
  const code = isClientOutdated ? CLIENT_OUTDATED_ERROR_CODE : rawCode
  const publicMessage = isUnexpected
    ? 'The Projects MCP tool failed unexpectedly. Check the server logs for details.'
    : isInvalidResponse
      ? `${MCP_OUTDATED_CAUSE} ${detail} ${MCP_UPDATE_INSTRUCTION}`
      : isClientOutdated && !detail.includes(MCP_OUTDATED_CAUSE)
        ? `${MCP_OUTDATED_CAUSE} ${detail}`
        : detail
  const routeDetails =
    typeof error !== 'string' && code === 'projects/not-found'
      ? z
          .object({ operation: z.string(), recovery: z.string() })
          .safeParse(error.details)
      : null
  const completenessDetails =
    typeof error !== 'string' && code === 'projects/planning-incomplete'
      ? z
          .object({
            documents: planImportResultSchema.shape.missingSections.unwrap(),
          })
          .safeParse(error.details)
      : null
  const completenessLines = completenessDetails?.success
    ? completenessDetails.data.documents.map((document) =>
        formatCompletenessMessage(
          'block',
          document.document,
          document.missingSections
        )
      )
    : []

  const displayMessage =
    typeof error !== 'string' && !isUnexpected
      ? appendErrorDetails(publicMessage, error, '\n')
      : publicMessage

  if (isUnexpected) {
    console.error('876 Projects MCP unexpected tool error:', detail)
  }

  return {
    isError: true,
    structuredContent: {
      error: {
        code,
        message: publicMessage,
        ...(typeof error !== 'string' && !isUnexpected
          ? {
              ...(error.param ? { param: error.param } : {}),
              ...(error.description ? { description: error.description } : {}),
              ...(error.blockers ? { blockers: error.blockers } : {}),
              ...(error.nextAction ? { nextAction: error.nextAction } : {}),
              ...(error.retryable !== undefined
                ? { retryable: error.retryable }
                : {}),
              ...(error.blocking !== undefined
                ? { blocking: error.blocking }
                : {}),
            }
          : {}),
        ...(typeof error !== 'string' &&
        error.details !== undefined &&
        !isUnexpected
          ? { details: error.details }
          : {}),
      },
    },
    content: [
      {
        type: 'text',
        text: [
          `Error [${code}]: ${displayMessage}${routeDetails?.success ? `\nOperation: ${routeDetails.data.operation}\n${routeDetails.data.recovery}` : ''}${typeof error !== 'string' && ['projects/forbidden', 'auth/forbidden-capability'].includes(code) && error.nextAction ? `\n${error.nextAction}` : ''}`,
          ...completenessLines,
        ].join('\n'),
      },
    ],
  }
}

export function formatRepository(repository: Repository): string {
  const url = repository.url ? ` (${repository.url})` : ''
  return `${repository.name}${url}`
}

export function formatRepositoryList(list: RepositoryList): string {
  if (list.data.length === 0) return '0 repositories found.'
  return list.data.map(formatRepository).join('\n')
}

export function formatRun(run: Run): string {
  const pattern = run.executionPattern ? `, ${run.executionPattern}` : ''
  const session = run.harnessSessionId
    ? `, session ${run.harnessSessionId}`
    : ''
  const result = run.result ? `; result: ${run.result}` : ''
  return `#${run.number} ${run.title} [${run.status}${result}] (${run.strategy}${pattern}${session}) (ID: ${run.id})`
}

/** One line per Run: where it stands and how long since it last changed. */
export function formatRunListItems(
  runs: readonly RunListItem[],
  now = Math.floor(Date.now() / 1000)
): string {
  if (runs.length === 0) return '0 Runs found.'
  return runs
    .map((run) => {
      const days = Math.max(0, Math.floor((now - run.updatedAt) / 86_400))
      return `${run.id} ${run.status} — ${run.issueKey} ${run.issueTitle} (${run.issueStatus}), ${days} ${days === 1 ? 'day' : 'days'} old`
    })
    .join('\n')
}

export function formatRunStep(step: RunStep): string {
  return `[${step.status}] ${step.key} — ${step.title} (ID: ${step.id})`
}

export function formatRunStepList(list: RunStepList): string {
  if (list.data.length === 0) return '0 Steps found.'
  return list.data.map(formatRunStep).join('\n')
}

export function formatIssueDeliveryProjection(
  projection: IssueDeliveryProjection
): string {
  const evidence = projection.evidence
  const parts = [
    `${evidence.activeRunIds.length} active / ${evidence.completedRunIds.length} completed runs`,
    `${evidence.openPullRequests.length} open / ${evidence.mergedPullRequests.length} merged PRs`,
    `${evidence.verificationPassed} passed / ${evidence.verificationFailed} failed checks`,
    `${evidence.semanticTasksCompleted} complete / ${evidence.semanticTasksPending} pending tasks`,
    evidence.reportsPresent ? 'reports present' : 'no reports',
  ]
  const acceptance = projection.acceptance.declared
    ? `declared, ${projection.acceptance.satisfied ? 'satisfied' : 'unsatisfied'}`
    : 'not declared'
  const lines = [
    `${projection.identifier} run state: ${projection.deliveryState} (workflow: ${projection.workflowState})`,
    `Evidence: ${parts.join(', ')}`,
    `Acceptance: ${acceptance}`,
    ...(projection.attributionStatus === 'unavailable'
      ? [
          'Attribution scan unavailable; an empty candidate list is not evidence of no gaps.',
        ]
      : []),
  ]
  if (projection.scope.length > 0)
    lines.push(`Scope: ${projection.scope.join(', ')}`)
  if (projection.unattributed.length > 0)
    lines.push(
      `Unattributed: ${projection.unattributed.map((candidate) => candidate.sha).join(', ')}`
    )
  if (projection.drift) lines.push(`Drift: ${projection.drift}`)
  if (projection.recommendedTransition)
    lines.push(
      `Recommended: ${projection.recommendedTransition.from} -> ${projection.recommendedTransition.to} (${projection.recommendedTransition.reasonCode})`
    )
  return lines.join('\n')
}

export function formatBrief(brief: Brief): string {
  const line = `[${brief.status}] ${brief.key} — ${brief.title} (ID: ${brief.id})`
  const warnings = (brief.warnings ?? []).map(
    (warning) =>
      `Warning: scope overlaps ${warning.phaseNumber ? `Phase ${warning.phaseNumber} ` : ''}brief '${warning.title}' on ${warning.paths.join(', ')}`
  )
  if (brief.missingSections?.length)
    warnings.push(
      formatCompletenessMessage('warn', brief.key, brief.missingSections)
    )
  return [line, ...warnings].join('\n')
}

export function formatBriefList(list: BriefList): string {
  if (list.data.length === 0) return '0 Briefs found.'
  return list.data.map(formatBrief).join('\n')
}

export function formatDecision(decision: Decision): string {
  if (!decision.displayId) {
    return `[${decision.status}] ${decision.title} (ID: ${decision.id})`
  }
  return `${decision.displayId} [${decision.status}] ${decision.title} (ID: ${decision.id})`
}

export function formatDecisionList(
  list:
    | DecisionList
    | { data: Decision[]; total_count?: number | null; has_more?: boolean }
): string {
  if (list.data.length === 0) return '0 Decisions found.'
  return list.data.map(formatDecision).join('\n')
}

export function formatDecisionReferences(
  data: {
    references: DecisionReference[]
    referencedBy: DecisionReference[]
  },
  displayIdOf: (decisionId: string) => string = (id) => id
): string {
  const lines: string[] = []
  for (const ref of data.references) {
    const block = ref.targetBlockId ? `#${ref.targetBlockId}` : ''
    const pinned =
      ref.pinnedRevision !== null && ref.pinnedRevision !== undefined
        ? ` (pinned r${ref.pinnedRevision})`
        : ''
    lines.push(
      `${ref.relation} ${ref.targetType} ${ref.targetId}${block}${pinned}`
    )
  }
  for (const ref of data.referencedBy) {
    const disp = displayIdOf(ref.decisionId)
    lines.push(`referenced by ${disp} (${ref.relation})`)
  }
  return lines.join('\n')
}

function formatTimestampDate(timestamp: number): string {
  const ms = timestamp > 1e11 ? timestamp : timestamp * 1000
  return new Date(ms).toISOString().slice(0, 10)
}

export function formatDecisionHistory(
  history: DecisionHistory,
  _displayId?: string
): string {
  const lines: string[] = []
  for (const rev of history.revisions) {
    const dateStr = formatTimestampDate(rev.createdAt)
    const author = rev.createdByUserId ?? rev.createdByExecutionId ?? 'unknown'
    const note = rev.note && rev.note.trim() ? rev.note.trim() : '(no note)'
    lines.push(`r${rev.revision} ${dateStr} ${author}: ${note}`)
  }
  if (history.supersedes && history.supersedes.length > 0) {
    const supersedesList = history.supersedes
      .map((d) => d.displayId ?? d.id)
      .join(', ')
    lines.push(`supersedes: ${supersedesList}`)
  }
  if (history.supersededBy) {
    const supersededByDisplay =
      history.supersededBy.displayId ?? history.supersededBy.id
    lines.push(`superseded by: ${supersededByDisplay}`)
  }
  return lines.join('\n')
}

export function formatDecisionImpact(
  impact: DecisionImpact,
  displayId: string
): string {
  const allItems = [
    ...(impact.docs ?? []),
    ...(impact.briefs ?? []),
    ...(impact.issues ?? []),
    ...(impact.goals ?? []),
    ...(impact.plans ?? []),
    ...(impact.phases ?? []),
    ...(impact.softwareEntities ?? []),
    ...(impact.codePaths ?? []),
    ...(impact.pullRequests ?? []),
    ...(impact.releases ?? []),
    ...(impact.conflicts ?? []),
  ]
  if (allItems.length === 0) {
    return `Nothing links to ${displayId} yet.`
  }

  const docsCount = impact.docs?.length ?? 0
  const briefsCount = impact.briefs?.length ?? 0
  const issuesCount = impact.issues?.length ?? 0
  const goalsCount = impact.goals?.length ?? 0
  const plansCount = impact.plans?.length ?? 0
  const phasesCount = impact.phases?.length ?? 0
  const entitiesCount = impact.softwareEntities?.length ?? 0
  const codePathsCount = impact.codePaths?.length ?? 0
  const prsCount = impact.pullRequests?.length ?? 0
  const conflictsCount = impact.conflicts?.length ?? 0

  const header = `Impact of ${displayId}: ${docsCount} doc pages, ${briefsCount} open Briefs, ${issuesCount} Issues, ${goalsCount} Goals, ${plansCount} Plans, ${phasesCount} phases, ${entitiesCount} software entities, ${codePathsCount} code paths, ${prsCount} pull requests, ${conflictsCount} conflicting Decisions.`

  const lines = [header]
  for (const item of allItems) {
    const label = item.label || item.id
    lines.push(`- ${item.type} ${label} (${item.relation})`)
  }
  return lines.join('\n')
}

export function formatExecution(execution: Execution): string {
  const role = execution.role
  const status = execution.status
  const model =
    execution.modelKey ?? execution.rawModelIdentifier ?? 'unknown model'
  const route = execution.routeKey
  const via = route ? ` via ${route}` : ''
  const goal = execution.reportResult ? ` (${execution.reportResult})` : ''
  return `${role} [${status}] ${model}${via}${goal} (ID: ${execution.id})`
}

/** One header line, shared by the list, submit receipt and full-report text. */
export function formatExecutionReportLine(
  report: ExecutionReport | ExecutionReportSummary
): string {
  const goal = report.result ? ` (${report.result})` : ''
  return `[${report.status}] ${report.kind} ${report.title}${goal} (ID: ${report.id}, seq ${report.sequence})`
}

/**
 * The header line, then for a full report (not a summary) its summary and
 * markdown body, so an agent reads the report from the tool's text.
 */
export function formatExecutionReport(
  report: ExecutionReport | ExecutionReportSummary
): string {
  const header = formatExecutionReportLine(report)
  if (!('bodyMarkdown' in report)) return header
  return [header, report.summary, report.bodyMarkdown]
    .filter((part) => part.trim().length > 0)
    .join('\n\n')
}

export function formatExecutionReportList(
  list: ExecutionReportSummaryList
): string {
  if (list.data.length === 0) return '0 execution reports found.'
  return list.data.map((report) => formatExecutionReportLine(report)).join('\n')
}

export function formatVerification(check: Verification): string {
  const details = [`ID: ${check.id}`]
  if (check.exitCode !== null && check.exitCode !== undefined) {
    details.push(`exitCode=${check.exitCode}`)
  }
  if (check.fingerprint) {
    details.push(`fingerprint=${check.fingerprint}`)
  }
  if (check.fresh !== undefined) {
    details.push(`fresh=${check.fresh}`)
  }
  if (check.machineId) {
    details.push(`machineId=${check.machineId}`)
  }
  if (check.outputDigest) {
    details.push(`outputDigest=${check.outputDigest}`)
  }
  return `[${check.status}] ${check.kind}/${check.level} ${check.name} (${details.join(', ')})`
}

export function formatAcceptanceCriterion(
  criterion: AcceptanceCriterion
): string {
  return `[${criterion.status}] ${criterion.description}`
}

export function formatAcceptanceCriterionList(
  list: AcceptanceCriterionList
): string {
  if (list.data.length === 0) return '0 acceptance criteria found.'
  return list.data.map(formatAcceptanceCriterion).join('\n')
}

function formatAttributionUtcDate(seconds: number): string {
  const d = new Date(Math.floor(seconds) * 1000)
  return d.toISOString().slice(0, 16).replace('T', ' ')
}

export type AttributionCommit = {
  sha: string
  committedAt: number
}

export type AttributionPathItem = {
  kind: 'execution' | 'commit'
  observedAt: number
  status: string
  path: string
  execution?: {
    id: string
    role: string
    harnessKey: string | null
    modelKey: string | null
    rawModelIdentifier?: string | null
    reasoningEffort: string | null
    briefId: string | null
    runId: string
    startedAt?: number | null
    endedAt?: number | null
  } | null
  brief?: {
    id: string
    key: string
    title: string
  } | null
  run?: {
    id: string
    title: string
  } | null
  commit?: AttributionCommit
  commits?: AttributionCommit[]
}

export type ExecutionAttributionResult = {
  execution: {
    id: string
    role: string
    harnessKey: string | null
    modelKey: string | null
    rawModelIdentifier?: string | null
    reasoningEffort: string | null
    briefId: string | null
    runId: string
    startedAt?: number | null
    endedAt?: number | null
  }
  brief?: {
    id: string
    key: string
    title: string
  } | null
  run?: {
    id: string
    title: string
  } | null
  change?: {
    id: string
    repositoryId: string
    baseRevision: string | null
    observedAt: number
    truncated: boolean
  } | null
  truncated?: boolean
  paths: Array<{
    path: string
    status: string
  }>
  commits: AttributionCommit[]
}

export function formatAttributionByPath(
  path: string,
  items: AttributionPathItem[]
): string {
  if (!items || items.length === 0) {
    return `No recorded agent changes for ${path}.`
  }

  const lines = items.map((item) => {
    const date = formatAttributionUtcDate(
      item.commit?.committedAt ?? item.observedAt
    )
    const runTitle = item.run?.title ?? 'unknown'

    if (item.kind === 'commit' || !item.execution) {
      const shortSha = item.commit?.sha.slice(0, 7) ?? 'unknown'
      return `${date} commit ${shortSha} in Run "${runTitle}": ${item.status} ${item.path}`
    }

    const harness = item.execution.harnessKey?.trim() || 'unknown'
    const model =
      item.execution.modelKey?.trim() ||
      item.execution.rawModelIdentifier?.trim() ||
      'unknown'
    const effortPart = item.execution.reasoningEffort?.trim()
      ? ` (${item.execution.reasoningEffort.trim()})`
      : ''
    const briefPart = item.brief?.key?.trim()
      ? ` on Brief ${item.brief.key.trim()}`
      : ''
    const commitsSuffix =
      item.commits && item.commits.length > 0
        ? ` → commits ${item.commits.map((c) => c.sha.slice(0, 7)).join(', ')}`
        : ''

    return `${date} ${harness}/${model}${effortPart}${briefPart} in Run "${runTitle}": ${item.status} ${item.path}${commitsSuffix}`
  })

  return lines.join('\n')
}

export function formatAttributionByExecution(
  result: ExecutionAttributionResult
): string {
  const harness = result.execution.harnessKey?.trim() || 'unknown'
  const model =
    result.execution.modelKey?.trim() ||
    result.execution.rawModelIdentifier?.trim() ||
    'unknown'
  const effortPart = result.execution.reasoningEffort?.trim()
    ? ` (${result.execution.reasoningEffort.trim()})`
    : ''
  const count = result.paths.length
  const isTruncated = Boolean(result.truncated || result.change?.truncated)
  const truncated = isTruncated ? ' (list truncated)' : ''

  const lines = [
    `${harness}/${model}${effortPart} changed ${count} files${truncated}:`,
  ]

  for (const p of result.paths) {
    lines.push(`- ${p.status} ${p.path}`)
  }

  if (result.commits && result.commits.length > 0) {
    lines.push(
      `Commits: ${result.commits.map((c) => c.sha.slice(0, 7)).join(', ')}`
    )
  }

  return lines.join('\n')
}

function formatReadinessLines(readiness?: ReleaseReadiness | null): string[] {
  if (!readiness) return []
  const lines = [`Readiness: ${readiness.state}`]
  for (const item of readiness.items) {
    const detail = item.detail ? ` — ${item.detail}` : ''
    lines.push(`  [${item.state}] ${item.label}${detail}`)
  }
  return lines
}

export function formatReleaseUnitList(list: ReleaseUnitList): string {
  if (list.items.length === 0) return '0 release units configured.'
  const lines = [
    `${list.items.length} release unit${list.items.length === 1 ? '' : 's'}:`,
  ]
  for (const unit of list.items) {
    const name = unit.packageName ?? unit.tagPrefix
    const path = unit.sourcePath ? ` (${unit.sourcePath})` : ''
    lines.push(
      `${unit.tagPrefix}  ${name}  [${unit.distribution}]${path} (ID: ${unit.id})`
    )
  }
  return lines.join('\n')
}

export function formatReleaseUnitStatus(status: ReleaseUnitStatus): string {
  const unitName = status.unit.packageName ?? status.unit.tagPrefix
  const lines = [
    `${unitName} (${status.unit.tagPrefix}) — next: ${status.proposedVersion ?? 'none'}`,
    ...formatReadinessLines(status.readiness),
  ]
  lines.push(`Unreleased changes: ${status.pending.length}`)
  for (const entry of status.pending) {
    lines.push(`  - [${entry.bump}/${entry.category}] ${entry.summary}`)
  }
  for (const current of status.current) {
    lines.push(
      `Current (${current.environment}/${current.edition}): ${current.version} [${current.deployment.status}]${current.deployment.url ? ` ${current.deployment.url}` : ''}`
    )
  }
  if (status.consumers.length > 0) {
    lines.push(`Consumers behind (${status.consumers.length}):`)
    for (const consumer of status.consumers) {
      const consumerLabel = consumer.unit.packageName ?? consumer.unit.tagPrefix
      lines.push(
        `  - ${consumerLabel}: production ${consumer.installedVersion ?? 'none'} (behind by ${consumer.behind ?? 'unknown'})`
      )
    }
  }
  return lines.join('\n')
}

export function formatRelease(release: Release): string {
  const lines = [
    `${release.name} ${release.version} [${release.status}] (${release.channel}, rev ${release.revision}) (ID: ${release.id})`,
  ]
  if (release.tag) lines.push(`Tag: ${release.tag}`)
  if (release.commitSha) lines.push(`Commit: ${release.commitSha}`)
  return lines.join('\n')
}

export function formatReleaseDetail(detail: ReleaseDetail): string {
  const lines = [
    formatRelease(detail),
    ...formatReadinessLines(detail.readiness),
  ]
  if (detail.changeEntries.length > 0) {
    lines.push(`Change entries (${detail.changeEntries.length}):`)
    for (const entry of detail.changeEntries) {
      lines.push(`  - [${entry.bump}/${entry.category}] ${entry.summary}`)
    }
  }
  if (
    Array.isArray(detail.billOfMaterials) &&
    detail.billOfMaterials.length > 0
  ) {
    lines.push(`Bill of materials: ${detail.billOfMaterials.length} entries`)
  }
  if (detail.deployments.length > 0) {
    lines.push(`Deployments (${detail.deployments.length}):`)
    for (const dep of detail.deployments) {
      lines.push(
        `  - ${dep.environment} [${dep.status}] ${dep.provider} (ID: ${dep.id})`
      )
    }
  }
  return lines.join('\n')
}

export function formatChangeEntry(entry: ChangeEntry): string {
  return `[${entry.bump}/${entry.category}] ${entry.summary}${entry.breaking ? ' (breaking)' : ''} (ID: ${entry.id})`
}

export function formatDeployment(deployment: Deployment): string {
  return `Deployment ${deployment.environment} [${deployment.status}] (${deployment.edition}/${deployment.provider})${deployment.url ? ` ${deployment.url}` : ''} (ID: ${deployment.id})`
}

export function formatRollbackResult(result: RollbackResult): string {
  const lines = [
    `Rolled back ${result.deployment.environment} ${result.fromVersion} -> ${result.toVersion} (replaced ${result.rolledBackDeploymentId}): ${formatDeployment(result.deployment)}`,
  ]
  if (result.withdrawn) {
    lines.push('Current release marked withdrawn.')
  }
  return lines.join('\n')
}

export function formatReleaseImpact(
  impact: Partial<ReleaseImpact & CoordinatedGoal>
): string {
  const lines: string[] = []
  if (impact.unit) {
    const count = impact.consumers?.length ?? 0
    lines.push(`${impact.unit}: ${count} consumer${count === 1 ? '' : 's'}`)
    for (const c of impact.consumers ?? []) {
      lines.push(
        `  - ${c.unit} (${c.projectName}, depth ${c.depth}): production ${c.productionVersion ?? 'none'}${c.source ? ` [${c.source}]` : ''}`
      )
    }
  }
  if (impact.goalId) {
    lines.push(
      `Coordinated Goal ${impact.goalId}: ${(impact.issues ?? []).length} issue(s)`
    )
    for (const issue of impact.issues ?? []) {
      lines.push(
        `  ${issue.step}/${issue.of} ${issue.identifier} (${issue.unit})`
      )
    }
  }
  return lines.join('\n') || '0 consumers affected.'
}

export function formatReleaseCompare(compare: ReleaseCompare): string {
  const lines = [
    `${compare.unit}: ${compare.from} -> ${compare.to}`,
    `Entries: ${compare.entries.length} (${compare.breaking.length} breaking)`,
  ]
  for (const entry of compare.entries) {
    lines.push(`  - ${entry.version} [${entry.category}] ${entry.summary}`)
  }
  if (compare.migrations.length > 0) {
    lines.push('Migrations:')
    for (const migration of compare.migrations) lines.push(`  - ${migration}`)
  }
  if (compare.billOfMaterials.length > 0) {
    lines.push('Bill of materials diff:')
    for (const diff of compare.billOfMaterials) {
      lines.push(
        `  - ${diff.package}: ${diff.change} (${diff.from ?? 'none'} -> ${diff.to ?? 'none'})`
      )
    }
  }
  return lines.join('\n')
}

export function formatShippedReport(report: ShippedReport): string {
  if (report.projects.length === 0) return 'No production releases in window.'
  const lines: string[] = []
  for (const project of report.projects) {
    lines.push(`${project.projectName} (${project.releases.length} releases):`)
    for (const rel of project.releases) {
      lines.push(`  ${rel.unit} ${rel.version} [${rel.edition}]`)
      if (rel.highlight) lines.push(`    Highlight: ${rel.highlight}`)
      for (const entry of rel.entries) {
        lines.push(`    - [${entry.category}] ${entry.summary}`)
      }
    }
  }
  return lines.join('\n')
}

export function formatReleaseNotesContext(ctx: ReleaseNotesContext): string {
  const lines = [
    `Release ${ctx.release.unitName} ${ctx.release.version} [${ctx.release.status}] (revision ${ctx.release.revision}, groupBy ${ctx.groupBy})`,
    `Settings: style=${ctx.settings.style}, locales=${ctx.settings.locales.join(',')}, approval=${ctx.settings.approval}, lintMode=${ctx.settings.lintMode}`,
    `Change entries: ${ctx.changeEntries.length}`,
  ]
  for (const entry of ctx.changeEntries) {
    const issueTag = entry.issue ? ` [${entry.issue.key}]` : ''
    lines.push(
      `  - [${entry.category}]${issueTag} ${entry.summary}${entry.breaking ? ' (breaking)' : ''}${entry.userVisible ? '' : ' (internal)'}`
    )
  }
  if (ctx.why.approvalDecision) {
    lines.push(
      `Why decision: ${ctx.why.approvalDecision.title} [${ctx.why.approvalDecision.status}]`
    )
  }
  if (ctx.why.waiverNote) {
    lines.push(`Waiver note: ${ctx.why.waiverNote}`)
  }
  if (ctx.verification.length > 0) {
    lines.push(`Verification records: ${ctx.verification.length}`)
    for (const v of ctx.verification) {
      lines.push(`  - ${v.command || v.name}: ${v.result}`)
    }
  }
  if (ctx.billOfMaterialsDiff.length > 0) {
    lines.push(`BOM changes: ${ctx.billOfMaterialsDiff.length}`)
  }
  return lines.join('\n')
}

export function formatReleaseNotesUpdate(
  release: ReleaseWithNotesWarnings
): string {
  const base = `${formatRelease(release)} notes updated (revision ${release.revision}).`
  if (release.warnings.length === 0) return base
  return [
    base,
    `Warnings (${release.warnings.length}):`,
    ...release.warnings.map(
      (w) =>
        `  - [${w.code}] (${w.view}${w.locale ? `:${w.locale}` : ''}) ${w.message}`
    ),
  ].join('\n')
}

export function formatDeliveryReport(report: DeliveryReport): string {
  const formatFigure = (
    label: string,
    figure: DeliveryReport['deploymentFrequency'],
    unit: string
  ) =>
    figure.value === null
      ? `${label}: ${figure.reason ?? 'Not enough deployments yet'} (sampleSize=${figure.sampleSize})`
      : `${label}: ${figure.value}${unit} (sampleSize=${figure.sampleSize})`
  const failureRatePercent =
    report.changeFailureRate.value === null
      ? report.changeFailureRate
      : {
          ...report.changeFailureRate,
          value: Math.round(report.changeFailureRate.value * 1000) / 10,
        }
  return [
    formatFigure('Deploys per week', report.deploymentFrequency, '/wk'),
    formatFigure('Lead time to production', report.leadTimeSeconds, 's'),
    formatFigure('Change failure rate', failureRatePercent, '%'),
    formatFigure('Time to restore', report.timeToRestoreSeconds, 's'),
  ].join('\n')
}
