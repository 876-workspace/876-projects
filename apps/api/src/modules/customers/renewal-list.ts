import type { RenewalListRow } from '@876/projects/contracts'
import { renewalViews } from '@876/projects/views'

import type { PrismaWhere } from '../../platform/views/compile.js'
import {
  dateColumn,
  derivedCondition,
  derivedCounts,
  holdsText,
  listCondition,
  ownColumn,
} from '../../platform/views/list-condition.js'
import { tableUnion } from '../../platform/views/table-union.js'
import { resourceListHandlers } from '../list-views/resource-list.js'
import {
  customerOptions,
  database,
  type CustomerListDeps,
} from './customer-list-parts.js'
import { nowUnixSeconds } from './kernel/timestamps.js'
import { WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES } from './renewals.schemas.js'
import { createRenewalsService } from './renewals.service.js'

const SOON_SECONDS = 30 * 86_400

/** Agreements that expire and warranties that end, read as one list. */
export function renewalList(deps: CustomerListDeps) {
  const service = createRenewalsService(deps)
  const { model, only, perKind } = tableUnion({
    agreement_expiry: {
      table: () => database(deps).agreement,
      columns: { dueAt: 'expiresAt' },
    },
    warranty_expiry: {
      table: () => database(deps).engagement,
      columns: { dueAt: 'warrantyEndsAt' },
    },
  })
  const count = (where: PrismaWhere) => model.count({ where })
  const kinds = {
    agreement_expiry: only('agreement_expiry'),
    warranty_expiry: only('warranty_expiry'),
  }
  const due = () => {
    const now = Math.floor(deps.now?.() ?? nowUnixSeconds())
    const soon = now + SOON_SECONDS
    return {
      past: { dueAt: { lt: now } },
      soon: { dueAt: { gte: now, lte: soon } },
      later: { dueAt: { gt: soon } },
    }
  }

  return resourceListHandlers<object, RenewalListRow>({
    resource: renewalViews,
    model: () => model,
    where: async ({ tenantId }, { q }) => ({
      data: {
        AND: [
          { tenantId, dueAt: { not: null } },
          perKind({
            agreement_expiry: {
              status: 'executed',
              ...(q ? { title: holdsText(q) } : {}),
            },
            warranty_expiry: {
              status: { in: [...WARRANTY_ELIGIBLE_ENGAGEMENT_STATUSES] },
              ...(q ? { name: holdsText(q) } : {}),
            },
          }),
        ],
      },
      error: null,
    }),
    fieldMap: () => ({
      due: derivedCondition(due()),
      kind: derivedCondition(kinds),
      customer: listCondition(ownColumn, 'billingCustomerId', false),
      dueAt: dateColumn('dueAt'),
    }),
    sortMap: { dueAt: 'dueAt' },
    groups: {
      due: (where) => derivedCounts(due(), count)(where),
      kind: derivedCounts(kinds, count),
      customer: 'billingCustomerId',
    },
    async options({ tenantId, organizationId }) {
      const db = database(deps)
      const read = {
        distinct: ['billingCustomerId' as const],
        select: { billingCustomerId: true },
      }
      const rows = await Promise.all([
        db.agreement.findMany({
          where: { tenantId, status: 'executed', expiresAt: { not: null } },
          ...read,
        }),
        db.engagement.findMany({
          where: { tenantId, warrantyEndsAt: { not: null } },
          ...read,
        }),
      ])
      return {
        customer: await customerOptions(deps, organizationId, rows.flat()),
      }
    },
    async items({ tenantId, organizationId }, ids) {
      const db = database(deps)
      const where = { tenantId, id: { in: ids } }
      const [agreements, engagements] = await Promise.all([
        db.agreement.findMany({ where }),
        db.engagement.findMany({ where }),
      ])
      const drafts = await service.draftReminders(
        organizationId,
        tenantId,
        agreements,
        engagements
      )
      return drafts.map((draft) => ({
        ...draft,
        id: (draft.agreementId ?? draft.engagementId)!,
      })) as RenewalListRow[]
    },
  })
}
