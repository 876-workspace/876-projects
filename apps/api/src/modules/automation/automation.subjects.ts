import { getError, type ProjectsError } from '../../http/errors.js'
import {
  toLayoutValue,
  type LayoutEntity,
  type LayoutValues,
} from '@876/projects/layout-rules'
import * as finance from '../finance/index.js'
import * as issues from '../issues/index.js'
import * as layouts from '../layouts/index.js'
import * as projects from '../projects/index.js'
import * as time from '../time/index.js'
import * as workStructure from '../work-structure/index.js'
import type {
  AutomationSubjectType,
  AutomationTrigger,
} from './automation.schemas.js'

export type SubjectSnapshot = {
  subjectType: AutomationSubjectType
  subjectId: string
  projectId: string | null
  values: LayoutValues
}

function scalar(value: unknown): string | null {
  const normalized = toLayoutValue(value)
  if (normalized === null || normalized === undefined) return null
  return Array.isArray(normalized) ? (normalized[0] ?? null) : normalized
}

/** Lower-case words of a text, so a rule can match a keyword with the `in` operator. */
export function keywordsOf(...texts: Array<string | null | undefined>) {
  return [
    ...new Set(
      texts
        .join(' ')
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((word) => word.length >= 3)
    ),
  ]
}

export function triggerSubjectType(
  trigger: AutomationTrigger
): AutomationSubjectType {
  switch (trigger) {
    case 'goal.completed':
      return 'goal'
    case 'time-entry.submitted':
      return 'time-entry'
    case 'budget.threshold-reached':
      return 'budget'
    case 'custom-record.created':
    case 'custom-record.updated':
    case 'custom-record.property-changed':
    case 'custom-record.button-pressed':
    case 'custom-record.status-changed':
      return 'custom-record'
    default:
      return 'work-item'
  }
}

async function layoutScope(
  includeLayout: boolean,
  organizationId: string,
  entity: LayoutEntity,
  workItemTypeId?: string | null
): Promise<string | null> {
  if (!includeLayout) return null
  const result = await layouts.resolveLayout(organizationId, entity, workItemTypeId)
  if (!result.data) return null
  return result.data.builtIn ? 'built-in' : result.data.id
}

export async function buildSubjectSnapshot(
  organizationId: string,
  subjectType: AutomationSubjectType,
  subjectId: string,
  projectIdOrKey?: string,
  includeLayout = false
): Promise<
  | { snapshot: SubjectSnapshot; error: null }
  | { snapshot: null; error: ProjectsError }
> {
  switch (subjectType) {
    case 'work-item': {
      const result = await issues.retrieve(organizationId, subjectId)
      if (result.error || !result.data)
        return {
          snapshot: null,
          error:
            result.error ?? getError('projects/automation-subject-not-found'),
        }
      const issue = result.data
      const triage = await workStructure.getTriageEntry(issue.id)
      return {
        snapshot: {
          subjectType,
          subjectId: issue.id,
          projectId: issue.projectId,
          values: {
            recordType: issue.typeKey,
            layoutId: issue.type
              ? await layoutScope(includeLayout, organizationId, 'work-item', issue.type.id)
              : null,
            // Routing vocabulary for Team triage entry rules.
            team: scalar(issue.teamId ?? null),
            source: scalar(triage?.source ?? null),
            triage: triage && triage.resolvedAt === null ? 'true' : null,
            keywords: keywordsOf(issue.title, issue.description),
            title: scalar(issue.title),
            description: scalar(issue.description),
            state: scalar(issue.status),
            priority: scalar(issue.priority),
            assignee: scalar(issue.assigneeUserId),
            dueDate: scalar(issue.dueDate),
            startDate: scalar(issue.plannedStartDate),
            plannedFinishDate: scalar(issue.plannedFinishDate),
            estimate: scalar(issue.estimate),
            labels: issue.labels.map((label) => label.id),
            goal: scalar(issue.goal?.id ?? null),
            taskList: scalar(issue.taskListId),
          },
        },
        error: null,
      }
    }
    case 'goal': {
      const result = await workStructure.retrieveGoal(
        organizationId,
        subjectId
      )
      if (result.error || !result.data)
        return {
          snapshot: null,
          error:
            result.error ?? getError('projects/automation-subject-not-found'),
        }
      const goal = result.data
      return {
        snapshot: {
          subjectType,
          subjectId: goal.id,
          projectId: goal.projectId,
          values: {
            recordType: 'goal',
            layoutId: await layoutScope(includeLayout, organizationId, 'goal'),
            title: scalar(goal.name),
            description: scalar(goal.description),
            state: scalar(goal.status),
            assignee: scalar(goal.ownerUserId),
            startDate: scalar(goal.startDate),
            dueDate: scalar(goal.targetDate),
          },
        },
        error: null,
      }
    }
    case 'project': {
      const result = await projects.retrieve(organizationId, subjectId)
      if (!result.data || result.error)
        return { snapshot: null, error: result.error ?? getError('projects/automation-subject-not-found') }
      const project = result.data
      return { snapshot: {
        subjectType,
        subjectId: project.id,
        projectId: project.id,
        values: {
          title: scalar(project.name),
          description: scalar(project.description),
          state: scalar(project.status),
          startDate: scalar(project.startDate),
          dueDate: scalar(project.targetDate),
        },
      }, error: null }
    }
    case 'time-entry': {
      const result = await time.retrieveTimeEntry(organizationId, subjectId)
      if (result.error || !result.data)
        return {
          snapshot: null,
          error:
            result.error ?? getError('projects/automation-subject-not-found'),
        }
      const entry = result.data
      return {
        snapshot: {
          subjectType,
          subjectId: entry.id,
          projectId: entry.projectId,
          values: {
            recordType: 'time-entry',
            userId: scalar(entry.userId),
            project: scalar(entry.projectId),
            issue: scalar(entry.issueId),
            billable: scalar(entry.billable),
            approvalStatus: scalar(entry.approvalStatus),
            durationMinutes: scalar(entry.durationMinutes),
          },
        },
        error: null,
      }
    }
    case 'budget': {
      if (!projectIdOrKey)
        return {
          snapshot: null,
          error: getError('projects/invalid-request', {
            param: 'projectId',
            description: 'Budget subjects require a project scope.',
          }),
        }
      const result = await finance.retrieveBudget(
        organizationId,
        projectIdOrKey,
        subjectId
      )
      if (result.error || !result.data)
        return {
          snapshot: null,
          error:
            result.error ?? getError('projects/automation-subject-not-found'),
        }
      const budget = result.data
      return {
        snapshot: {
          subjectType,
          subjectId: budget.id,
          projectId: budget.projectId,
          values: {
            recordType: 'budget',
            scope: scalar(budget.scope),
            threshold: scalar(budget.thresholdPercent),
            project: scalar(budget.projectId),
          },
        },
        error: null,
      }
    }
    case 'custom-record': {
      const modules = await import('../custom-modules/index.js')
      const result = await modules.retrieveRecordForAutomation(
        organizationId,
        subjectId
      )
      if (result.error || !result.data)
        return {
          snapshot: null,
          error:
            result.error ?? getError('projects/automation-subject-not-found'),
        }
      const record = result.data
      const values: LayoutValues = {
        title: scalar(record.title),
        state: scalar(record.statusKey),
        project: scalar(record.projectId),
        module: scalar(record.moduleKey),
        recordType: record.moduleKey,
        layoutId: await layoutScope(includeLayout, organizationId, `custom-module:${record.moduleKey}`),
      }
      for (const [fieldKey, fieldValue] of Object.entries(record.fields))
        values[`cf:${fieldKey}`] = scalar(
          fieldValue as string | string[] | null
        )
      return {
        snapshot: {
          subjectType,
          subjectId: record.id,
          projectId: record.projectId,
          values,
        },
        error: null,
      }
    }
  }
}
