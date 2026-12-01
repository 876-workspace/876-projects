import { normalizeRepository } from '@876/projects/repository-identity'
import { generateId } from '../../platform/ids.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { canReleaseEarly } from '@876/projects/path-claims'

/** Paths one checkout reports at most; the rest are summarized by a shorter prefix on the machine. */
export const UNCOMMITTED_PATH_LIMIT = 500

export type CheckoutReport = {
  /** Hash of the checkout path. */
  checkout: string
  /** Remote URL or normalized repository. */
  repository: string
  branch: string | null
  /** The session whose process tree has the checkout as cwd; absent is `unattributed`. */
  executionId?: string | null
  paths: readonly string[]
}

/**
 * Replaces the uncommitted paths one machine reports (paths only, no content).
 * Only organization-registered repositories are kept, so a private checkout
 * of anything else is never shared; a checkout that is clean or absent from
 * the report loses its row.
 */
export async function reportUncommitted(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    machineId: string
    checkouts: readonly CheckoutReport[]
    /** Remote URLs of the organization's registered repositories. */
    registeredRepositories: readonly (string | null)[]
    timestamp: bigint
  }
): Promise<{ kept: number; dropped: number }> {
  const registered = new Set(
    input.registeredRepositories
      .map((url) => (url ? normalizeRepository(url) : ''))
      .filter(Boolean)
  )
  const keep = new Map<string, CheckoutReport & { repository: string }>()
  for (const checkout of input.checkouts) {
    const repository = normalizeRepository(checkout.repository)
    if (!registered.has(repository) || checkout.paths.length === 0) continue
    keep.set(checkout.checkout, { ...checkout, repository })
  }
  const deleted = await tx.uncommittedWork.deleteMany({
    where: {
      tenantId: input.tenantId,
      machineId: input.machineId,
      checkout: { notIn: [...keep.keys()] },
    },
  })
  for (const checkout of keep.values()) {
    const data = {
      repository: checkout.repository,
      branch: checkout.branch,
      executionId: checkout.executionId ?? null,
      paths: checkout.paths.slice(0, UNCOMMITTED_PATH_LIMIT),
      reportedAt: input.timestamp,
    }
    await tx.uncommittedWork.upsert({
      where: {
        tenantId_machineId_checkout: {
          tenantId: input.tenantId,
          machineId: input.machineId,
          checkout: checkout.checkout,
        },
      },
      create: {
        id: generateId('uncommittedWork'),
        tenantId: input.tenantId,
        machineId: input.machineId,
        checkout: checkout.checkout,
        ...data,
      },
      update: data,
    })
  }
  return { kept: keep.size, dropped: deleted.count }
}

export type EarlyReleaseResult =
  | { released: true; issueId: string | null }
  | { released: false; reason: 'not-found' | 'forbidden' }

/**
 * Releases an offline machine's uncommitted claim before the machine returns.
 * Only the work's owner or a project admin may; the release is recorded on
 * the Issue the work was attributed to.
 */
export async function releaseUncommittedEarly(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    uncommittedId: string
    actorUserId: string | null
    actorIsProjectAdmin: boolean
    timestamp: bigint
  }
): Promise<EarlyReleaseResult> {
  const row = await tx.uncommittedWork.findFirst({
    where: { tenantId: input.tenantId, id: input.uncommittedId },
  })
  if (!row) return { released: false, reason: 'not-found' }
  const claim = row.executionId
    ? await tx.issueClaim.findFirst({
        where: { tenantId: input.tenantId, executionId: row.executionId },
        orderBy: { startedAt: 'desc' },
        select: { issueId: true, ownerUserId: true },
      })
    : null
  if (
    !canReleaseEarly({
      actorUserId: input.actorUserId,
      actorIsProjectAdmin: input.actorIsProjectAdmin,
      holderUserId: claim?.ownerUserId ?? null,
    })
  )
    return { released: false, reason: 'forbidden' }
  await tx.uncommittedWork.delete({ where: { id: row.id } })
  if (claim)
    await tx.issueEvent.create({
      data: {
        id: generateId('issueEvent'),
        tenantId: input.tenantId,
        issueId: claim.issueId,
        actorType: input.actorUserId ? 'user' : 'system',
        actorId: input.actorUserId,
        actorUserId: input.actorUserId,
        type: 'claim_released_early',
        toValue: row.repository,
        metadata: { branch: row.branch, paths: row.paths.slice(0, 20) },
        createdAt: input.timestamp,
      },
    })
  return { released: true, issueId: claim?.issueId ?? null }
}
