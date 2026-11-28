import { normalizeKnowledgePath } from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import type { KnowledgeActor } from '../software/knowledge.actor.js'

export type SourceRow = Prisma.KnowledgeSourceGetPayload<object>

export type LinkedProject = {
  projectId: string
  rootPath: string
  project: { id: string; key: string; tenantId: string; visibility: string }
}

/**
 * The project that owns the record behind a tracked source: a Decision's
 * project, the project of a glossary file's terms, or shared (`null`) for a
 * glossary map. `undefined` means the source has no linked record to infer from.
 */
export type SourceOwner = string | null | undefined

export function matchProjectByRootPath(
  filePath: string,
  links: readonly LinkedProject[]
): LinkedProject | null {
  const norm = normalizeKnowledgePath(filePath)
  let best: LinkedProject | null = null
  let bestLen = -1
  for (const link of links) {
    const root = normalizeKnowledgePath(link.rootPath ?? '').replace(/\/+$/, '')
    if (!root) continue
    if (norm === root || norm.startsWith(`${root}/`)) {
      if (root.length > bestLen) {
        best = link
        bestLen = root.length
      }
    }
  }
  return best
}

/**
 * Resolves the owning project (or `null` for shared scope) implied by a
 * source's kind and repository-relative path against that repository's project
 * links. Used when a source has no linked record yet, for `PUT /knowledge-sources`,
 * and to validate rebind destinations.
 */
export function resolvePathScopeForRepository(
  kind: string,
  filePath: string,
  links: readonly LinkedProject[]
): LinkedProject | null {
  if (kind === 'glossary-map') return null
  const byRoot = matchProjectByRootPath(filePath, links)
  if (byRoot) return byRoot
  if (kind === 'glossary') {
    const isRootGlossary = normalizeKnowledgePath(filePath) === 'GLOSSARY.md'
    if (isRootGlossary && links.length > 1) return null
    return links.length === 1 ? links[0]! : null
  }
  const rootLink = links.find(
    (link) => normalizeKnowledgePath(link.rootPath ?? '') === ''
  )
  return rootLink ?? (links.length === 1 ? links[0]! : null)
}

export async function loadRepositoryLinks(
  tenantId: string,
  repositoryIds: readonly string[]
): Promise<Map<string, LinkedProject[]>> {
  const uniqueIds = [...new Set(repositoryIds)]
  const byRepo = new Map<string, LinkedProject[]>()
  if (uniqueIds.length === 0) return byRepo
  const rows = (await prisma.projectRepository.findMany({
    where: {
      tenantId,
      repositoryId:
        uniqueIds.length === 1 ? uniqueIds[0]! : { in: uniqueIds },
    },
    include: {
      project: {
        select: { id: true, key: true, tenantId: true, visibility: true },
      },
    },
  })) as Array<LinkedProject & { repositoryId: string }>
  for (const row of rows) {
    const list = byRepo.get(row.repositoryId) ?? []
    list.push(row)
    byRepo.set(row.repositoryId, list)
  }
  return byRepo
}

export async function loadSourceOwners(
  tenantId: string,
  sources: readonly Pick<
    SourceRow,
    'id' | 'kind' | 'recordType' | 'recordId'
  >[]
): Promise<Map<string, SourceOwner>> {
  const owners = new Map<string, SourceOwner>()
  const decisionIds = sources
    .filter((src) => src.recordType === 'decision' && src.recordId)
    .map((src) => src.recordId as string)
  const glossaryIds = sources
    .filter((src) => src.kind === 'glossary')
    .map((src) => src.id)
  const decisions =
    decisionIds.length > 0
      ? await prisma.decision.findMany({
          where: { tenantId, id: { in: decisionIds } },
          select: { id: true, projectId: true, provenance: true },
        })
      : []
  const terms =
    glossaryIds.length > 0
      ? await prisma.glossaryTerm.findMany({
          where: { tenantId, knowledgeSourceId: { in: glossaryIds } },
          select: { knowledgeSourceId: true, projectId: true },
        })
      : []
  for (const src of sources) {
    if (src.kind === 'glossary-map') owners.set(src.id, null)
    else if (src.kind === 'glossary') {
      const term = terms.find((row) => row.knowledgeSourceId === src.id)
      owners.set(src.id, term ? term.projectId : undefined)
    } else {
      const decision = decisions.find((row) => row.id === src.recordId)
      owners.set(src.id, decision ? decision.projectId : undefined)
    }
  }
  return owners
}

export function resolveSourceOwnerProjectId(
  source: Pick<SourceRow, 'id' | 'kind' | 'path'>,
  owners: ReadonlyMap<string, SourceOwner>,
  repoLinks: readonly LinkedProject[]
): string | null {
  const owner = owners.get(source.id)
  if (owner !== undefined) return owner
  return (
    resolvePathScopeForRepository(source.kind, source.path, repoLinks)
      ?.projectId ?? null
  )
}

/**
 * Per-source read visibility in a single-project or monorepo repository (D11 &
 * plan §6): a delegated worker sees only its own project's sources (and shared
 * glossary files, never another project's sources or glossary maps); a person
 * or attested service caller never sees a hidden private project's sources or a
 * glossary map in a repository containing a hidden project.
 */
export function canReadKnowledgeSource(
  source: Pick<SourceRow, 'id' | 'kind' | 'path'>,
  actor: KnowledgeActor,
  resolvedOwnerProjectId: string | null,
  repoLinks: readonly LinkedProject[],
  hiddenProjectIdSet: ReadonlySet<string>
): boolean {
  if (
    actor.kind === 'service' &&
    !actor.readableProjectIds &&
    !actor.attestedUserId &&
    !actor.delegatedProjectId
  ) {
    return true
  }
  if (actor.delegatedProjectId) {
    if (!repoLinks.some((link) => link.projectId === actor.delegatedProjectId)) {
      return false
    }
    if (source.kind === 'glossary-map') return false
    if (resolvedOwnerProjectId !== null) {
      return resolvedOwnerProjectId === actor.delegatedProjectId
    }
    return source.kind === 'glossary'
  }
  if (repoLinks.length === 0) return false
  const hasReadableRepoLink = repoLinks.some(
    (link) => !hiddenProjectIdSet.has(link.projectId)
  )
  if (!hasReadableRepoLink) return false
  if (resolvedOwnerProjectId !== null) {
    return !hiddenProjectIdSet.has(resolvedOwnerProjectId)
  }
  if (source.kind === 'glossary') return true
  // Shared non-glossary sources (such as GLOSSARY-MAP.md) can enumerate every
  // project in a monorepo, so require read access to every linked project.
  return repoLinks.every((link) => !hiddenProjectIdSet.has(link.projectId))
}
