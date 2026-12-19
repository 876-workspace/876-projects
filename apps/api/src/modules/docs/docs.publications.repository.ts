import { DOCS_SET_KEYS, type DocsSetKey } from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { docsSetByKey } from './docs.catalog.js'

type Db = Prisma.TransactionClient | typeof prisma

const MAX_SLUG_ATTEMPTS = 20

export type PublicationRow = {
  id: string
  tenantId: string
  projectId: string
  kind: string
  title: string
  slug: string
  description: string | null
  subjectEntityId: string | null
  visibility: string
  profile: string
  position: number
  createdAt: bigint
  updatedAt: bigint
}

export type PublicationPageRow = {
  id: string
  key: string
  title: string
  unitKind: string | null
  unitKey: string | null
  parentPageId: string | null
  navigationOrder: number | null
}

/** Position of a kind in the reader: the order of DOCS_SET_KEYS. */
export function publicationPosition(kind: DocsSetKey): number {
  return Math.max(0, DOCS_SET_KEYS.indexOf(kind))
}

function slugPart(value: string): string {
  return (
    value
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'subject'
  )
}

/**
 * Default title: `<Project> <Set label>`, or `<Project> <Subject> <Set label>`
 * when the publication documents one entity, such as one SDK package.
 */
export function defaultPublicationTitle(
  projectName: string,
  kind: DocsSetKey,
  subjectName: string | null
): string {
  return [projectName, subjectName, docsSetByKey(kind).label]
    .filter((part): part is string => Boolean(part && part.trim()))
    .join(' ')
}

export function candidateSlug(
  kind: DocsSetKey,
  subjectKey: string | null,
  attempt: number
): string {
  const base = subjectKey ? `${kind}-${slugPart(subjectKey)}` : kind
  return attempt === 1 ? base : `${base}-${attempt}`
}

async function findByKindAndSubject(
  db: Db,
  tenantId: string,
  projectId: string,
  kind: DocsSetKey,
  subjectEntityId: string | null
) {
  return db.docsPublication.findFirst({
    where: { tenantId, projectId, kind, subjectEntityId },
  })
}

/**
 * Idempotent provisioning on (project, kind, subject entity) (D02). Returns
 * the existing publication, or creates one, moving to a numbered slug when
 * the slug is already taken by another publication.
 */
export async function provisionPublicationTx(
  db: Db,
  input: {
    tenantId: string
    projectId: string
    kind: DocsSetKey
    subjectEntityId?: string | null
    title?: string
  }
): Promise<{ publication: PublicationRow; created: boolean }> {
  const subjectEntityId = input.subjectEntityId ?? null
  const existing = await findByKindAndSubject(
    db,
    input.tenantId,
    input.projectId,
    input.kind,
    subjectEntityId
  )
  if (existing) return { publication: existing, created: false }
  const project = await db.project.findFirst({
    where: { tenantId: input.tenantId, id: input.projectId },
    select: { name: true },
  })
  if (!project) throw new Error('Project not found for publication.')
  const subject = subjectEntityId
    ? await db.softwareEntity.findFirst({
        where: {
          tenantId: input.tenantId,
          projectId: input.projectId,
          id: subjectEntityId,
        },
        select: { key: true, name: true },
      })
    : null
  if (subjectEntityId && !subject)
    throw new Error('Publication subject entity not found in this project.')
  const title =
    input.title ??
    defaultPublicationTitle(project.name, input.kind, subject?.name ?? null)
  const now = BigInt(Math.floor(Date.now() / 1000))
  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    // ON CONFLICT DO NOTHING: a concurrent writer or a slug held by another
    // publication leaves no row, and the lookup below decides what happened.
    const inserted = await db.docsPublication.createMany({
      data: [
        {
          id: generateId('docsPublication'),
          tenantId: input.tenantId,
          projectId: input.projectId,
          kind: input.kind,
          title,
          slug: candidateSlug(input.kind, subject?.key ?? null, attempt),
          subjectEntityId,
          position: publicationPosition(input.kind),
          createdAt: now,
          updatedAt: now,
        },
      ],
      skipDuplicates: true,
    })
    const found = await findByKindAndSubject(
      db,
      input.tenantId,
      input.projectId,
      input.kind,
      subjectEntityId
    )
    if (found) return { publication: found, created: inserted.count > 0 }
  }
  throw new Error('Cannot find a free slug for the publication.')
}

export async function listPublications(tenantId: string, projectId: string) {
  const [rows, counts] = await Promise.all([
    prisma.docsPublication.findMany({
      where: { tenantId, projectId },
      orderBy: [{ position: 'asc' }, { title: 'asc' }, { id: 'asc' }],
    }),
    prisma.docsPage.groupBy({
      by: ['publicationId'],
      where: { tenantId, projectId, archivedAt: null },
      _count: { _all: true },
    }),
  ])
  const countById = new Map(
    counts.map((row) => [row.publicationId, row._count._all])
  )
  return rows.map((row) => ({
    publication: row,
    pageCount: countById.get(row.id) ?? 0,
  }))
}

export async function findPublication(
  tenantId: string,
  projectId: string,
  ref: string
) {
  return prisma.docsPublication.findFirst({
    where: { tenantId, projectId, OR: [{ id: ref }, { slug: ref }] },
  })
}

export async function listPublicationPages(
  tenantId: string,
  projectId: string,
  publicationId: string
): Promise<PublicationPageRow[]> {
  return prisma.docsPage.findMany({
    where: { tenantId, projectId, publicationId, archivedAt: null },
    select: {
      id: true,
      key: true,
      title: true,
      unitKind: true,
      unitKey: true,
      parentPageId: true,
      navigationOrder: true,
    },
  })
}
