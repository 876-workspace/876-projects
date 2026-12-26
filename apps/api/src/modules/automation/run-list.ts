import type { AutomationRunListRow } from '@876/projects/contracts'
import { automationRunViews } from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { getError } from '../../http/errors.js'
import {
  dateColumn,
  searchColumns,
} from '../../platform/views/list-condition.js'
import {
  resourceListHandlers,
  scopeIdSchema,
} from '../list-views/resource-list.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { serializeAutomationRun } from './automation.serializers.js'
import { ruleReadError } from './rule-access.js'

/** The runs of one rule; the request must name it. */
export const automationRunList = resourceListHandlers<
  { rule?: string },
  AutomationRunListRow
>({
  resource: automationRunViews,
  long: true,
  scope: { rule: scopeIdSchema },
  model: () => prisma.automationRun,
  async where({ req, res, organizationId, tenantId }, { rule, q }) {
    const found = rule
      ? await prisma.automationRule.findFirst({
          where: { tenantId, id: rule, deletedAt: null },
          select: { id: true, projectId: true },
        })
      : null
    if (!found)
      return {
        data: null,
        error: getError('projects/automation-rule-not-found'),
      }
    const access = getRequestProjectAccessScope(res)
    if (access && !access.unrestricted) {
      const error = await ruleReadError(
        req,
        res,
        organizationId,
        tenantId,
        found.projectId
      )
      if (error) return { data: null, error }
    }
    return {
      data: {
        AND: [
          { tenantId, ruleId: found.id },
          searchColumns(q, 'errorCode', 'eventId'),
        ],
      },
      error: null,
    }
  },
  fieldMap: () => ({
    errorCode: { path: 'errorCode', type: 'text', nullable: true },
    status: { path: 'status' },
    attempt: { path: 'attempt', type: 'number' },
    startedAt: dateColumn('startedAt'),
  }),
  sortMap: { startedAt: 'startedAt' },
  groups: { status: 'status' },
  items: async ({ tenantId }, ids) =>
    (
      await prisma.automationRun.findMany({
        where: { tenantId, id: { in: ids } },
      })
    ).map(serializeAutomationRun) as AutomationRunListRow[],
})
