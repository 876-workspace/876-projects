import type { LabelListRow } from '@876/projects/contracts'
import { labelViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import {
  listCondition,
  ownColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import { serializeLabel } from './labels.serializers.js'

/** The organization's labels and label groups that are in use. */
export const labelList = resourceListHandlers<object, LabelListRow>({
  resource: labelViews,
  model: () => prisma.label,
  where: async ({ tenantId }, { q }) => ({
    data: {
      AND: [
        { tenantId, archivedAt: null },
        searchColumns(q, 'name', 'description'),
      ],
    },
    error: null,
  }),
  fieldMap: () => ({
    name: { path: 'name', type: 'text' },
    group: listCondition(ownColumn, 'parentId', true),
  }),
  sortMap: { name: 'name', createdAt: 'createdAt' },
  async items({ tenantId }, ids) {
    const rows = await prisma.label.findMany({
      where: { tenantId, id: { in: ids } },
      include: {
        parent: { select: { name: true } },
        _count: { select: { children: { where: { archivedAt: null } } } },
      },
    })
    return rows.map((row) => ({
      ...serializeLabel(row),
      groupName: row.parent?.name ?? null,
      childCount: row._count.children,
    }))
  },
})
