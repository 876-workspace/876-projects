import type { CaptureListRow } from '@876/projects/contracts'
import { captureViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  dateColumn,
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import {
  projectListWhere,
  requestProjectListScope,
} from '../software/project-access.js'
import { serializeCapture, type CaptureRow } from './captures.serializers.js'

export const captureList = resourceListHandlers<object, CaptureListRow>({
  resource: captureViews,
  model: () => prisma.capture,
  async where({ tenantId, req, res }, { q }) {
    const scope = await requestProjectListScope(req, res)
    return {
      data: {
        AND: [
          { tenantId },
          projectListWhere(scope),
          searchColumns(q, 'title', 'body'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    title: { path: 'title', type: 'text' },
    status: { path: 'status' },
    project: listCondition(ownColumn, 'projectId', true),
    createdBy: listCondition(ownColumn, 'createdBy', false),
    source: { path: 'source', nullable: true },
    createdAt: dateColumn('createdAt'),
    updatedAt: dateColumn('updatedAt'),
  }),
  sortMap: { createdAt: 'createdAt', updatedAt: 'updatedAt', title: 'title' },
  groups: {
    status: 'status',
    project: 'projectId',
    createdBy: 'createdBy',
    source: 'source',
  },
  async items({ tenantId, req, res }, ids) {
    const rows = await prisma.capture.findMany({
      where: { tenantId, id: { in: ids } },
    })
    const scope = await requestProjectListScope(req, res)
    const [projects, issues] = await Promise.all([
      prisma.project.findMany({
        where: { tenantId, id: { in: rows.flatMap((r) => r.projectId ?? []) } },
        select: { id: true, name: true },
      }),
      // An idea can become an issue in a project the reader can't open.
      prisma.issue.findMany({
        where: {
          tenantId,
          deletedAt: null,
          id: { in: rows.flatMap((row) => row.promotedIssueId ?? []) },
          ...projectListWhere(scope),
        },
        select: { id: true, identifier: true, title: true },
      }),
    ])
    return rows.map((row) => ({
      ...serializeCapture(row as CaptureRow),
      projectName:
        projects.find(({ id }) => id === row.projectId)?.name ?? null,
      promotedIssue:
        issues.find(({ id }) => id === row.promotedIssueId) ?? null,
    }))
  },
})
