import { getError, type ProjectsError } from '../../http/errors.js'
import {
  GANTT_HOLIDAYS_KEY,
  ganttHolidayDates,
} from '@876/projects/preferences'
import { resolveForProject } from '../preferences/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './gantt.repository.js'
import { computeCriticalPath } from './gantt.scheduling.js'
import type { GanttQuery } from './gantt.schemas.js'
import {
  actualFinishFor,
  issueActualStart,
  issuePlannedFinish,
  issuePlannedStart,
  percentCompleteForStatus,
  goalRowId,
  serializeGanttEdge,
  subItemRowId,
  taskListRowId,
  workItemRowId,
  type GanttIssueRow,
  type SerializedGantt,
  type SerializedGanttRow,
  type SerializedGanttSlack,
} from './gantt.serializers.js'
import { resolveProject } from './projects.service.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

async function resolveTenant(organizationId: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenant: null, error: getError('projects/tenant-not-found') }
  return { tenant, error: null }
}

function percentForIssues(issues: GanttIssueRow[]): number {
  if (issues.length === 0) return 0
  let done = 0
  for (const issue of issues) {
    if (issue.status === 'done' || issue.status === 'canceled') done += 1
  }
  return Math.round((done / issues.length) * 100)
}

// Rows are produced parent first. Roll missing summary dates up from visible
// descendants in reverse order without changing any work item dates.
function fillSummaryDates(rows: SerializedGanttRow[]) {
  const reportedByParent = new Map<string, { start: number; end: number }>()
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index]!
    const descendants = reportedByParent.get(row.id)
    const isSummary = row.kind === 'goal' || row.kind === 'task-list'
    if (isSummary) {
      const start = row.plannedStart ?? descendants?.start ?? row.plannedFinish
      const end = row.plannedFinish ?? descendants?.end ?? row.plannedStart
      // An explicit target or start wins if the inferred opposite end would
      // invert the summary. Two explicit dates remain as recorded.
      row.plannedStart =
        row.plannedStart === null &&
        start !== null &&
        end !== null &&
        start > end
          ? end
          : start
      row.plannedFinish =
        row.plannedFinish === null &&
        start !== null &&
        end !== null &&
        end < start
          ? start
          : end
    }
    if (!row.parentRowId) continue
    const dates = [
      row.plannedStart,
      row.plannedFinish,
      descendants?.start ?? null,
      descendants?.end ?? null,
    ].filter((date): date is number => date !== null)
    if (dates.length === 0) continue
    const sibling = reportedByParent.get(row.parentRowId)
    reportedByParent.set(row.parentRowId, {
      start: Math.min(...dates, sibling?.start ?? Infinity),
      end: Math.max(...dates, sibling?.end ?? -Infinity),
    })
  }
}

export async function getGantt(
  organizationId: string,
  projectIdOrKey: string,
  query: GanttQuery
): Promise<ServiceResult<SerializedGantt>> {
  const resolved = await resolveTenant(organizationId)
  if (resolved.error || !resolved.tenant)
    return { data: null, error: resolved.error }
  const tenantId = resolved.tenant.id

  const project = await resolveProject(tenantId, projectIdOrKey)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const [goals, taskLists, issues, preferences] = await Promise.all([
    repository.listGanttGoals(tenantId, project.id),
    repository.listGanttTaskLists(tenantId, project.id),
    repository.listGanttIssues(tenantId, project.id),
    resolveForProject(organizationId, project.id, [GANTT_HOLIDAYS_KEY]),
  ])

  const issueIds = issues.map((issue) => issue.id)
  const dependencies =
    issueIds.length > 0
      ? await repository.listGanttDependencies(tenantId, issueIds)
      : []

  const projectEdges = dependencies.filter(
    (edge) =>
      issueIds.includes(edge.predecessorIssueId) &&
      issueIds.includes(edge.successorIssueId)
  )

  const schedulingIssues = issues.map((issue) => ({
    id: issue.id,
    plannedStart: issuePlannedStart(issue),
    plannedFinish: issuePlannedFinish(issue),
    plannedDurationMinutes: issue.plannedDurationMinutes,
  }))
  const schedulingEdges = projectEdges.map((edge) => ({
    id: edge.id,
    predecessorIssueId: edge.predecessorIssueId,
    successorIssueId: edge.successorIssueId,
    type: edge.type,
    lagMinutes: edge.lagMinutes,
  }))
  const scheduling = computeCriticalPath(schedulingIssues, schedulingEdges)
  const criticalSet = new Set(scheduling.criticalIssueIds)

  const rows: SerializedGanttRow[] = []
  const childrenByParent = new Map<string, GanttIssueRow[]>()
  for (const issue of issues) {
    if (issue.parentIssueId) {
      const bucket = childrenByParent.get(issue.parentIssueId) ?? []
      bucket.push(issue)
      childrenByParent.set(issue.parentIssueId, bucket)
    }
  }
  const rootIssues = issues.filter((issue) => issue.parentIssueId === null)
  const rootByTaskList = new Map<string, GanttIssueRow[]>()
  const rootByGoal = new Map<string, GanttIssueRow[]>()
  const rootUnassigned: GanttIssueRow[] = []
  for (const issue of rootIssues) {
    if (issue.taskListId) {
      const bucket = rootByTaskList.get(issue.taskListId) ?? []
      bucket.push(issue)
      rootByTaskList.set(issue.taskListId, bucket)
    } else if (issue.goalId) {
      const bucket = rootByGoal.get(issue.goalId) ?? []
      bucket.push(issue)
      rootByGoal.set(issue.goalId, bucket)
    } else {
      rootUnassigned.push(issue)
    }
  }

  const taskListsByGoal = new Map<string, typeof taskLists>()
  const ungroupedTaskLists: typeof taskLists = []
  for (const list of taskLists) {
    if (list.goalId) {
      const bucket = taskListsByGoal.get(list.goalId) ?? []
      bucket.push(list)
      taskListsByGoal.set(list.goalId, bucket)
    } else {
      ungroupedTaskLists.push(list)
    }
  }

  function pushIssueWithSubItems(
    issue: GanttIssueRow,
    parentRowId: string | null,
    isSubItem: boolean
  ) {
    const rowId = isSubItem ? subItemRowId(issue.id) : workItemRowId(issue.id)
    rows.push({
      object: 'gantt-row',
      id: rowId,
      kind: isSubItem ? 'sub-item' : 'work-item',
      parentRowId,
      issueId: issue.id,
      name: issue.title,
      plannedStart: issuePlannedStart(issue),
      plannedFinish: issuePlannedFinish(issue),
      actualStart: issueActualStart(issue),
      actualFinish: actualFinishFor(issue),
      percentComplete: issue.percentComplete ?? percentCompleteForStatus(issue.status),
      isCritical: criticalSet.has(issue.id),
    })
    if (query.includeSubItems) {
      const children = childrenByParent.get(issue.id) ?? []
      for (const child of children) {
        pushIssueWithSubItems(child, rowId, true)
      }
    }
  }

  function pushTaskListGroup(
    taskListId: string,
    taskListName: string,
    plannedStart: number | null,
    plannedFinish: number | null,
    parentRowId: string | null,
    memberIssues: GanttIssueRow[]
  ) {
    const rowId = taskListRowId(taskListId)
    rows.push({
      object: 'gantt-row',
      id: rowId,
      kind: 'task-list',
      parentRowId,
      issueId: null,
      name: taskListName,
      plannedStart,
      plannedFinish,
      actualStart: null,
      actualFinish: null,
      percentComplete: percentForIssues(memberIssues),
      isCritical: false,
    })
    for (const issue of memberIssues) {
      pushIssueWithSubItems(issue, rowId, false)
    }
  }

  for (const goal of goals) {
    const goalId = goalRowId(goal.id)
    const goalIssues = issues.filter(
      (issue) => issue.goalId === goal.id
    )
    const goalStart =
      goal.startDate === null || goal.startDate === undefined
        ? null
        : Number(goal.startDate)
    const goalFinish =
      goal.targetDate === null || goal.targetDate === undefined
        ? null
        : Number(goal.targetDate)
    rows.push({
      object: 'gantt-row',
      id: goalId,
      kind: 'goal',
      parentRowId: null,
      issueId: null,
      name: goal.name,
      plannedStart: goalStart,
      plannedFinish: goalFinish,
      actualStart: null,
      actualFinish: null,
      percentComplete: percentForIssues(
        goalIssues.filter((issue) => issue.parentIssueId === null)
      ),
      isCritical: false,
    })
    const lists = taskListsByGoal.get(goal.id) ?? []
    for (const list of lists) {
      const memberIssues = rootByTaskList.get(list.id) ?? []
      const listStart =
        list.startDate === null || list.startDate === undefined
          ? null
          : Number(list.startDate)
      const listFinish =
        list.targetDate === null || list.targetDate === undefined
          ? null
          : Number(list.targetDate)
      pushTaskListGroup(
        list.id,
        list.name,
        listStart,
        listFinish,
        goalId,
        memberIssues
      )
    }
    const unlisted = rootByGoal.get(goal.id) ?? []
    for (const issue of unlisted) {
      pushIssueWithSubItems(issue, goalId, false)
    }
  }

  for (const list of ungroupedTaskLists) {
    const memberIssues = rootByTaskList.get(list.id) ?? []
    const listStart =
      list.startDate === null || list.startDate === undefined
        ? null
        : Number(list.startDate)
    const listFinish =
      list.targetDate === null || list.targetDate === undefined
        ? null
        : Number(list.targetDate)
    pushTaskListGroup(
      list.id,
      list.name,
      listStart,
      listFinish,
      null,
      memberIssues
    )
  }

  for (const issue of rootUnassigned) {
    pushIssueWithSubItems(issue, null, false)
  }

  fillSummaryDates(rows)

  let rangeStart: number | null = null
  let rangeEnd: number | null = null
  for (const row of rows) {
    if (row.plannedStart !== null) {
      rangeStart =
        rangeStart === null || row.plannedStart < rangeStart
          ? row.plannedStart
          : rangeStart
    }
    if (row.plannedFinish !== null) {
      rangeEnd =
        rangeEnd === null || row.plannedFinish > rangeEnd
          ? row.plannedFinish
          : rangeEnd
    }
  }

  const slack = rows.flatMap((row): SerializedGanttSlack[] => {
    if (!row.issueId) return []
    const timing = scheduling.timings.get(row.issueId)
    if (!timing || timing.totalFloatSeconds <= 0) return []
    return [
      {
        issueId: row.issueId,
        earliestFinish: timing.earliestFinish,
        latestFinish: timing.latestFinish,
      },
    ]
  })

  return {
    data: {
      slack,
      object: 'gantt',
      rows,
      edges: projectEdges.map(serializeGanttEdge),
      criticalIssueIds: scheduling.criticalIssueIds,
      holidayDates: ganttHolidayDates(
        preferences.data?.find(({ key }) => key === GANTT_HOLIDAYS_KEY)?.value
      ),
      range: { start: rangeStart, end: rangeEnd },
    },
    error: null,
  }
}
