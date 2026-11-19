import type { Prisma } from '../../db/generated/prisma/client.js'
import * as software from '../software/index.js'

const PUBLISHED_UNIT_STATUSES = new Set(['draft', 'verified'])

export interface PublishedUnitPageRef {
  id: string
  entityId: string | null
  publishedRevisionId: string | null
  unitStatus: string | null
}

/**
 * Raises the owning Software entity's `docDepth` to `documented` once a unit
 * page has a published revision and a non-stub status (`draft` or `verified`).
 * Sets `docPageId` only when the entity does not already have one, never
 * downgrades `docDepth`, and leaves `reviewState` untouched.
 */
export async function advanceUnitEntityDocDepth(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    page: PublishedUnitPageRef
  }
) {
  const { page } = input
  if (!page.entityId) return null
  if (!page.publishedRevisionId) return null
  if (!page.unitStatus || !PUBLISHED_UNIT_STATUSES.has(page.unitStatus))
    return null
  return software.setEntityDocDepth(
    input.tenantId,
    input.projectId,
    page.entityId,
    'documented',
    page.id,
    tx
  )
}
