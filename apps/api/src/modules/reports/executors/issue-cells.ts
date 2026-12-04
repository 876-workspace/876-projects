import type { IssueRecord } from '../../statistics/datasets/issues.js'
import type { ReportCells } from './types.js'

/** The cells every Issue-grain report shares. */
export function issueCells(record: IssueRecord): ReportCells {
  return {
    id: record.id,
    identifier: record.identifier,
    title: record.title,
    project: record.projectId,
    'project-name': record.projectName,
    status: record.status,
    'status-category': record.category,
    type: record.typeKey,
    priority: record.priority,
    assignee: record.assigneeUserId,
    goal: record.goalId,
    estimate: record.estimate,
    'due-date': record.dueDate,
    'created-at': record.createdAt,
    'started-at': record.startedAt,
    'completed-at': record.completedAt,
  }
}
