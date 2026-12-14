import type {
  ConsolidatedEvidence,
  DuplicateEvidenceApply,
  DuplicateEvidencePreview,
  DuplicateEvidenceResult,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  canBulkEditIssue,
  type IssueTeamIdentity,
} from './issue-team-authorization.js'
import { transaction } from './issues.repository.js'
import { resolveIssue } from './issues.service.js'
import type { IssueRow } from './issues.serializers.js'

type Viewer = {
  identity: IssueTeamIdentity
  userId: string
  customers: boolean
  canRead: (id: string) => Promise<boolean>
}
type WorkItem = Pick<
  IssueRow,
  | 'id'
  | 'identifier'
  | 'projectId'
  | 'teamId'
  | 'deletedAt'
  | 'archivedAt'
  | 'clientVisible'
>
type Result<T> = { data: T; error: null } | { data: null; error: ProjectsError }
const missing = () => ({
  data: null,
  error: getError('projects/issue-not-found'),
})

export function permitsEvidence(duplicate: WorkItem, canonical: WorkItem) {
  return (
    duplicate.id !== canonical.id &&
    duplicate.deletedAt === null &&
    canonical.deletedAt === null &&
    duplicate.projectId !== null &&
    duplicate.projectId === canonical.projectId &&
    (duplicate.teamId ?? null) === (canonical.teamId ?? null) &&
    (!canonical.clientVisible || duplicate.clientVisible === true)
  )
}

const isMarked = (
  client: Pick<Prisma.TransactionClient, 'issueRelation'>,
  tenantId: string,
  duplicate: WorkItem,
  canonical: WorkItem
) =>
  client.issueRelation.findFirst({
    where: {
      tenantId,
      sourceIssueId: duplicate.id,
      targetIssueId: canonical.id,
      type: 'duplicates',
      directed: true,
    },
    select: { id: true },
  })

function urlAllowed(value: string): boolean {
  try {
    return ['https:', 'http:'].includes(new URL(value).protocol)
  } catch {
    return false
  }
}

async function sourceAndCanonical(
  viewer: Viewer,
  issueRef: string,
  canonicalRef: string
) {
  const tenantId = viewer.identity.tenantId
  const [duplicate, canonical] = await Promise.all([
    resolveIssue(tenantId, issueRef),
    resolveIssue(tenantId, canonicalRef),
  ])
  if (
    !duplicate ||
    !canonical ||
    duplicate.id === canonical.id ||
    duplicate.deletedAt !== null ||
    canonical.deletedAt !== null ||
    duplicate.archivedAt != null ||
    canonical.archivedAt != null
  )
    return null
  for (const item of [duplicate, canonical])
    if (
      !(await viewer.canRead(item.id)) ||
      !(await canBulkEditIssue(viewer.identity, item))
    )
      return null
  return { duplicate, canonical }
}

function legacyLinks(
  client: Pick<Prisma.TransactionClient, 'attachmentLink'>,
  tenantId: string,
  issue: WorkItem
) {
  return client.attachmentLink.findMany({
    where: { tenantId, issueId: issue.id, projectId: issue.projectId ?? '' },
    orderBy: { id: 'asc' },
    take: 50,
    select: { id: true, url: true, name: true },
  })
}

async function relatedRequests(
  client: Pick<Prisma.TransactionClient, 'changeOrderIssue' | 'clientRequest'>,
  tenantId: string,
  issue: WorkItem
) {
  const links = await client.changeOrderIssue.findMany({
    where: { tenantId, issueId: issue.id },
    select: { changeOrderId: true },
    orderBy: { changeOrderId: 'asc' },
    take: 50,
  })
  if (!links.length || !issue.projectId) return []
  // Read-only customer associations: no mutation of approved change-order scope or CRM requests.
  return client.clientRequest.findMany({
    where: {
      tenantId,
      projectId: issue.projectId,
      changeOrderId: { in: links.map((link) => link.changeOrderId) },
    },
    select: { id: true, number: true },
    orderBy: { id: 'asc' },
    take: 50,
  })
}

export async function previewEvidence(
  viewer: Viewer,
  issueRef: string,
  canonicalRef: string
): Promise<Result<DuplicateEvidencePreview>> {
  const pair = await sourceAndCanonical(viewer, issueRef, canonicalRef)
  if (!pair) return missing()
  const { duplicate, canonical } = pair
  const tenantId = viewer.identity.tenantId
  const canConsolidate = permitsEvidence(duplicate, canonical)
  const [marked, links, requests] = await Promise.all([
    isMarked(prisma, tenantId, duplicate, canonical),
    canConsolidate ? legacyLinks(prisma, tenantId, duplicate) : [],
    canConsolidate && viewer.customers
      ? relatedRequests(prisma, tenantId, duplicate)
      : [],
  ])
  return {
    data: {
      duplicateId: duplicate.id,
      canonicalId: canonical.id,
      canonicalIdentifier: canonical.identifier,
      marked: Boolean(marked),
      canConsolidate,
      items: [
        ...links
          .filter((item) => urlAllowed(item.url))
          .map((item) => ({
            kind: 'attachment-link' as const,
            referenceId: item.id,
            name: item.name || 'Attachment link',
          })),
        ...requests.map((item) => ({
          kind: 'customer-request' as const,
          referenceId: item.id,
          name: `Customer request #${item.number}`,
        })),
      ],
    },
    error: null,
  }
}

export async function consolidateEvidence(
  viewer: Viewer,
  issueRef: string,
  input: DuplicateEvidenceApply
): Promise<Result<DuplicateEvidenceResult>> {
  const pair = await sourceAndCanonical(
    viewer,
    issueRef,
    input.canonicalIssueRef
  )
  if (!pair) return missing()
  if (!permitsEvidence(pair.duplicate, pair.canonical))
    return { data: null, error: getError('projects/duplicate-evidence-scope') }
  const tenantId = viewer.identity.tenantId
  return transaction(async (tx) => {
    const ids = [pair.duplicate.id, pair.canonical.id].sort()
    const locked: WorkItem[] = []
    for (const id of ids) {
      const issue = await tx.retrieveIssueForUpdate(tenantId, id)
      if (!issue) return missing()
      locked.push(issue)
    }
    const duplicate = locked.find((item) => item.id === pair.duplicate.id)!
    const canonical = locked.find((item) => item.id === pair.canonical.id)!
    if (
      !permitsEvidence(duplicate, canonical) ||
      duplicate.teamId !== pair.duplicate.teamId ||
      duplicate.projectId !== pair.duplicate.projectId ||
      duplicate.archivedAt != null ||
      canonical.archivedAt != null
    )
      return {
        data: null,
        error: getError('projects/duplicate-evidence-scope'),
      }
    const client = tx.transactionClient
    if (!(await isMarked(client, tenantId, duplicate, canonical)))
      return {
        data: null,
        error: getError('projects/duplicate-evidence-relation-required'),
      }

    const [links, existingLegacy, requests, existingRequests] =
      await Promise.all([
        legacyLinks(client, tenantId, duplicate),
        legacyLinks(client, tenantId, canonical),
        viewer.customers ? relatedRequests(client, tenantId, duplicate) : [],
        viewer.customers ? relatedRequests(client, tenantId, canonical) : [],
      ])
    const dedup = new Set<string>()
    const skipped: DuplicateEvidenceResult['skipped'] = []
    const accepted = []
    let alreadyPresent = 0
    for (const item of input.selection) {
      const key = `${item.kind}:${item.referenceId}`
      if (dedup.has(key)) {
        alreadyPresent += 1
        continue
      }
      dedup.add(key)
      // The authenticated web service is the Storage link authority for these IDs.
      // Display rechecks the current source Storage link again before exposing the file.
      if (item.kind === 'attachment-link') {
        const link = links.find(
          (candidate) => candidate.id === item.referenceId
        )
        if (!link || !urlAllowed(link.url)) {
          skipped.push({
            ...item,
            reason: 'The source attachment link is no longer available.',
          })
          continue
        }
        if (existingLegacy.some((candidate) => candidate.url === link.url)) {
          alreadyPresent += 1
          continue
        }
      }
      if (
        item.kind === 'customer-request' &&
        !requests.some((candidate) => candidate.id === item.referenceId)
      ) {
        skipped.push({
          ...item,
          reason: 'The customer request is no longer available in this scope.',
        })
        continue
      }
      if (
        item.kind === 'customer-request' &&
        existingRequests.some((candidate) => candidate.id === item.referenceId)
      ) {
        alreadyPresent += 1
        continue
      }
      accepted.push({
        ...item,
        tenantId,
        sourceIssueId: duplicate.id,
        canonicalIssueId: canonical.id,
        createdByUserId: viewer.userId,
        createdAt: toDbUnixSeconds(nowUnixSeconds()),
      })
    }
    const { count } = accepted.length
      ? await client.duplicateEvidenceReference.createMany({
          data: accepted,
          skipDuplicates: true,
        })
      : { count: 0 }
    if (count)
      await tx.createEvent({
        id: generateId('issueEvent'),
        tenantId,
        issueId: canonical.id,
        actorType: 'user',
        actorId: viewer.userId,
        actorUserId: viewer.userId,
        type: 'duplicate-evidence-added',
        createdAt: toDbUnixSeconds(nowUnixSeconds()),
      })
    return {
      data: {
        added: count,
        alreadyPresent: alreadyPresent + accepted.length - count,
        skipped,
      },
      error: null,
    }
  })
}

export async function readConsolidatedEvidence(
  viewer: Viewer,
  issueRef: string
): Promise<Result<ConsolidatedEvidence>> {
  const tenantId = viewer.identity.tenantId
  const canonical = await resolveIssue(tenantId, issueRef)
  if (
    !canonical ||
    canonical.deletedAt !== null ||
    !(await viewer.canRead(canonical.id))
  )
    return missing()
  const rows = await prisma.duplicateEvidenceReference.findMany({
    where: { tenantId, canonicalIssueId: canonical.id },
    orderBy: [{ createdAt: 'desc' }, { referenceId: 'asc' }],
    take: 100,
  })
  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    if (row.kind === 'customer-request' && !viewer.customers) continue
    const list = groups.get(row.sourceIssueId) ?? []
    list.push(row)
    groups.set(row.sourceIssueId, list)
  }
  const result: ConsolidatedEvidence = []
  for (const [id, group] of groups) {
    const source = await resolveIssue(tenantId, id)
    if (
      !source ||
      !permitsEvidence(source, canonical) ||
      !(await viewer.canRead(source.id)) ||
      !(await isMarked(prisma, tenantId, source, canonical))
    )
      continue
    const links = group.some((row) => row.kind === 'attachment-link')
      ? await legacyLinks(prisma, tenantId, source)
      : []
    const requests = group.some((row) => row.kind === 'customer-request')
      ? await relatedRequests(prisma, tenantId, source)
      : []
    for (const row of group) {
      const common = {
        sourceIssueId: source.id,
        sourceIdentifier: source.identifier,
        referenceId: row.referenceId,
      }
      if (row.kind === 'storage-file')
        result.push({ ...common, kind: row.kind, name: '', url: null })
      if (row.kind === 'attachment-link') {
        const link = links.find((item) => item.id === row.referenceId)
        if (link && urlAllowed(link.url))
          result.push({
            ...common,
            kind: row.kind,
            name: link.name ?? 'Attachment link',
            url: link.url,
          })
      }
      if (row.kind === 'customer-request') {
        const request = requests.find((item) => item.id === row.referenceId)
        if (request)
          result.push({
            ...common,
            kind: row.kind,
            name: `Customer request #${request.number}`,
            url: null,
          })
      }
    }
  }
  return { data: result, error: null }
}
