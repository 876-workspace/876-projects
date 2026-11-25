import { createHash } from 'node:crypto'

import {
  normalizeKnowledgePath,
  parseKnowledgeFile,
  type KnowledgeParseError,
  type KnowledgeSource,
  type KnowledgeSourceRebind,
  type KnowledgeSyncInput,
  type KnowledgeSyncItemOutcome,
  type KnowledgeSyncResult,
  type ParsedAdrDocument,
  type ParsedGlossaryDocument,
  type ParsedKnowledgeDocument,
} from '@876/projects/contracts'

import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { normalizeRemoteUrl } from '../guidance/guidance.remote-url.js'
import {
  canWriteProject,
  canWriteSharedScope,
  isUniqueViolation,
  recordKnowledgeEvent,
  resolveProjectScope,
  resolveTenantId,
  type KnowledgeActor,
} from '../software/knowledge.actor.js'
import { canAccessRepository, serializeSource } from './glossary.service.js'
import {
  loadSourceOwners,
  matchProjectByRootPath,
  resolvePathScopeForRepository,
  type LinkedProject,
  type SourceOwner,
  type SourceRow,
} from './glossary.scope.js'

async function resolveRepositoryByRef(tenantId: string, ref: string) {
  const trimmed = ref.trim()
  const byIdOrName = await prisma.repository.findFirst({
    where: { tenantId, OR: [{ id: trimmed }, { name: trimmed }] },
    select: { id: true, name: true, url: true, defaultBranch: true },
  })
  if (byIdOrName) return byIdOrName
  const normalized = normalizeRemoteUrl(trimmed)
  const candidates = await prisma.repository.findMany({
    where: { tenantId, url: { not: null } },
    select: { id: true, name: true, url: true, defaultBranch: true },
    take: 500,
  })
  return (
    candidates.find(
      (repo) => repo.url !== null && normalizeRemoteUrl(repo.url) === normalized
    ) ?? null
  )
}

function normalizePrefix(prefix: string | undefined): string {
  if (!prefix) return ''
  const norm = normalizeKnowledgePath(prefix).replace(/\/+$/, '')
  return norm ? `${norm}/` : ''
}

function transformSplitPath(
  oldPath: string,
  stripPrefix: string,
  addPrefix: string
): string | null {
  const norm = normalizeKnowledgePath(oldPath)
  let stripped = norm
  if (stripPrefix) {
    if (!norm.startsWith(stripPrefix)) return null
    stripped = norm.slice(stripPrefix.length)
  }
  return addPrefix ? `${addPrefix}${stripped}` : stripped
}

type ProjectRow = {
  id: string
  key: string
  tenantId: string
  visibility: string
}

/** Everything a scope decision needs, with write checks cached for one request. */
type ScopeContext = {
  organizationId: string
  tenantId: string
  actor: KnowledgeActor
  links: readonly LinkedProject[]
  fallbackProjectId: string | null
  fallbackShared: boolean
  mapProjectByPath: ReadonlyMap<string, string | null>
  hasGlossaryMap: boolean
  writeProject: (
    project: ProjectRow
  ) => Promise<{ ok: true } | { ok: false; error: ProjectsError }>
  writeShared: () => Promise<{ ok: true } | { ok: false; error: ProjectsError }>
  explicitProject: (ref: string) => Promise<string | null>
}

function createScopeContext(
  base: Omit<ScopeContext, 'writeProject' | 'writeShared' | 'explicitProject'>
): ScopeContext {
  const projectChecks = new Map<
    string,
    Promise<{ ok: true } | { ok: false; error: ProjectsError }>
  >()
  let sharedCheck: Promise<
    { ok: true } | { ok: false; error: ProjectsError }
  > | null = null
  const explicitChecks = new Map<string, Promise<string | null>>()
  return {
    ...base,
    writeProject: (project) => {
      let check = projectChecks.get(project.id)
      if (!check) {
        check = canWriteProject(project, base.actor)
        projectChecks.set(project.id, check)
      }
      return check
    },
    writeShared: () => {
      sharedCheck ??= canWriteSharedScope(base.tenantId, base.actor)
      return sharedCheck
    },
    explicitProject: (ref) => {
      let check = explicitChecks.get(ref)
      if (!check) {
        check = resolveProjectScope(
          base.organizationId,
          ref,
          base.actor,
          'write'
        ).then((resolved) => (resolved.error ? null : resolved.scope.projectId))
        explicitChecks.set(ref, check)
      }
      return check
    },
  }
}

/** A scope failure: the caller may not write where the file says it belongs. */
type ScopeFailure = { ok: false; reason: string }
const SHARED_REFUSED =
  'Shared records need write access to every project in the organization.'

async function sharedScope(
  ctx: ScopeContext
): Promise<{ ok: true; projectId: null } | ScopeFailure> {
  const access = await ctx.writeShared()
  return access.ok
    ? { ok: true, projectId: null }
    : { ok: false, reason: SHARED_REFUSED }
}

async function projectScope(
  ctx: ScopeContext,
  link: LinkedProject,
  filePath: string
): Promise<{ ok: true; projectId: string } | ScopeFailure> {
  const access = await ctx.writeProject(link.project)
  return access.ok
    ? { ok: true, projectId: link.projectId }
    : {
        ok: false,
        reason:
          access.error.code === 'projects/project-not-found' ||
          link.project.visibility === 'private'
            ? `No write access to the target scope for ${filePath}.`
            : `No write access to project ${link.project.key} for ${filePath}.`,
      }
}

async function resolveGlossaryScope(
  ctx: ScopeContext,
  doc: ParsedGlossaryDocument,
  filePath: string
): Promise<{ ok: true; projectId: string | null } | ScopeFailure> {
  const explicit = doc.project ?? ctx.mapProjectByPath.get(filePath) ?? null
  if (explicit) {
    if (explicit.toLowerCase() === 'shared') return sharedScope(ctx)
    const resolved = await ctx.explicitProject(explicit)
    if (!resolved) {
      return {
        ok: false,
        reason: `Project "${explicit}" was not found or is not writable in this organization.`,
      }
    }
    return { ok: true, projectId: resolved }
  }

  const byRoot = matchProjectByRootPath(filePath, ctx.links)
  if (byRoot) return projectScope(ctx, byRoot, filePath)

  const isRootGlossary = normalizeKnowledgePath(filePath) === 'GLOSSARY.md'
  if (isRootGlossary && (ctx.links.length > 1 || ctx.hasGlossaryMap)) {
    return sharedScope(ctx)
  }
  if (ctx.fallbackShared) return sharedScope(ctx)
  if (ctx.fallbackProjectId) {
    return { ok: true, projectId: ctx.fallbackProjectId }
  }
  if (ctx.links.length === 1) {
    return projectScope(ctx, ctx.links[0]!, filePath)
  }
  return sharedScope(ctx)
}

async function resolveAdrScope(
  ctx: ScopeContext,
  doc: ParsedAdrDocument,
  filePath: string
): Promise<{ ok: true; projectId: string } | ScopeFailure> {
  if (doc.project) {
    const resolved = await ctx.explicitProject(doc.project)
    if (!resolved) {
      return {
        ok: false,
        reason: `Project "${doc.project}" was not found or is not writable in this organization.`,
      }
    }
    return { ok: true, projectId: resolved }
  }

  const byRoot = matchProjectByRootPath(filePath, ctx.links)
  if (byRoot) return projectScope(ctx, byRoot, filePath)

  if (ctx.fallbackProjectId) {
    return { ok: true, projectId: ctx.fallbackProjectId }
  }
  const rootLink = ctx.links.find(
    (link) => normalizeKnowledgePath(link.rootPath) === ''
  )
  const chosen = rootLink ?? ctx.links[0] ?? null
  if (chosen) return projectScope(ctx, chosen, filePath)
  return {
    ok: false,
    reason:
      'No project is linked to this repository; link a project or specify project in frontmatter.',
  }
}

/** A glossary map describes the whole repository, so it is shared scope. */
async function resolveMapScope(
  ctx: ScopeContext
): Promise<{ ok: true; projectId: null } | ScopeFailure> {
  return sharedScope(ctx)
}

async function canWritePathScope(
  ctx: ScopeContext,
  kind: string,
  filePath: string,
  links: readonly LinkedProject[]
): Promise<{ ok: true } | { ok: false; error: ProjectsError }> {
  const destination = resolvePathScopeForRepository(kind, filePath, links)
  if (destination) return ctx.writeProject(destination.project)
  return ctx.writeShared()
}

async function loadSourceDecisionProvenance(
  tenantId: string,
  sources: readonly SourceRow[]
): Promise<Map<string, string>> {
  const ids = sources
    .filter((src) => src.recordType === 'decision' && src.recordId)
    .map((src) => src.recordId as string)
  if (ids.length === 0) return new Map()
  const rows = await prisma.decision.findMany({
    where: { tenantId, id: { in: ids } },
    select: { id: true, provenance: true },
  })
  return new Map(rows.map((row) => [row.id, row.provenance]))
}

/** Write access to the scope an existing source's record lives in. */
async function canWriteOwner(
  ctx: ScopeContext,
  owner: SourceOwner
): Promise<boolean> {
  if (owner === undefined) return true
  if (owner === null) return (await ctx.writeShared()).ok
  const project = await prisma.project.findFirst({
    where: { id: owner, tenantId: ctx.tenantId },
    select: { id: true, key: true, tenantId: true, visibility: true },
  })
  if (!project) return false
  return (await ctx.writeProject(project)).ok
}

function sha256Hex(content: string): string {
  return createHash('sha256').update(content, 'utf8').digest('hex')
}

function hashKey(hash: string): string {
  return hash
    .trim()
    .toLowerCase()
    .replace(/^sha256:/, '')
}

function sameStringArray(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx])
}

function sameAlternatives(a: unknown, b: unknown): boolean {
  return JSON.stringify(a ?? []) === JSON.stringify(b ?? [])
}

/**
 * Rebinds an existing KnowledgeSource to a new repository and/or path (e.g.
 * during a repository split) while preserving its stable ID, linked Decision or
 * GlossaryTerm records, and full revision history.
 */
export async function rebindSource(
  actor: KnowledgeActor,
  organizationId: string,
  sourceId: string,
  patch: KnowledgeSourceRebind
): Promise<ServiceResult<KnowledgeSource>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId

  const existing = await prisma.knowledgeSource.findFirst({
    where: { id: sourceId, tenantId },
  })
  if (!existing) {
    return {
      data: null,
      error: getError('projects/knowledge-source-not-found'),
    }
  }
  const sourceAccess = await canAccessRepository(
    tenantId,
    existing.repositoryId,
    actor,
    'write'
  )
  if (!sourceAccess.ok) {
    return {
      data: null,
      error: sourceAccess.hidden
        ? getError('projects/knowledge-source-not-found')
        : sourceAccess.error,
    }
  }

  let targetRepositoryId = existing.repositoryId
  if (patch.repositoryId && patch.repositoryId !== existing.repositoryId) {
    const targetRepo = await resolveRepositoryByRef(
      tenantId,
      patch.repositoryId
    )
    if (!targetRepo) {
      return {
        data: null,
        error: getError('projects/repository-not-found'),
      }
    }
    const targetAccess = await canAccessRepository(
      tenantId,
      targetRepo.id,
      actor,
      'write'
    )
    if (!targetAccess.ok) {
      return {
        data: null,
        error: targetAccess.hidden
          ? getError('projects/repository-not-found')
          : targetAccess.error,
      }
    }
    targetRepositoryId = targetRepo.id
  }

  const nextPath = patch.path
    ? normalizeKnowledgePath(patch.path)
    : existing.path
  if (
    targetRepositoryId === existing.repositoryId &&
    nextPath === existing.path
  ) {
    return { data: serializeSource(existing), error: null }
  }

  // Moving a source needs write access to the project that owns its record
  // (old) and to the project (or shared scope) the new location belongs to.
  const links = (await prisma.projectRepository.findMany({
    where: { tenantId, repositoryId: targetRepositoryId },
    include: {
      project: {
        select: { id: true, key: true, tenantId: true, visibility: true },
      },
    },
  })) as LinkedProject[]
  const oldLinks =
    existing.repositoryId === targetRepositoryId
      ? links
      : ((await prisma.projectRepository.findMany({
          where: { tenantId, repositoryId: existing.repositoryId },
          include: {
            project: {
              select: { id: true, key: true, tenantId: true, visibility: true },
            },
          },
        })) as LinkedProject[])
  const ctx = createScopeContext({
    organizationId,
    tenantId,
    actor,
    links,
    fallbackProjectId: null,
    fallbackShared: false,
    mapProjectByPath: new Map(),
    hasGlossaryMap: false,
  })
  const owners = await loadSourceOwners(tenantId, [existing])
  const existingOwner = owners.get(existing.id)
  const canWriteOld =
    existingOwner !== undefined
      ? await canWriteOwner(ctx, existingOwner)
      : (await canWritePathScope(ctx, existing.kind, existing.path, oldLinks))
          .ok
  if (!canWriteOld) {
    return { data: null, error: getError('projects/forbidden') }
  }
  const destScope = resolvePathScopeForRepository(
    existing.kind,
    nextPath,
    links
  )
  const destAccess = await canWritePathScope(
    ctx,
    existing.kind,
    nextPath,
    links
  )
  if (!destAccess.ok) {
    return {
      data: null,
      error: actor.delegatedProjectId
        ? getError('projects/forbidden')
        : destAccess.error,
    }
  }

  const at = toDbUnixSeconds(nowUnixSeconds())
  try {
    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.knowledgeSource.update({
        where: { id: existing.id },
        data: {
          repositoryId: targetRepositoryId,
          path: nextPath,
          updatedAt: at,
        },
      })
      if (existing.recordType === 'decision' && existing.recordId) {
        const nextProjectId = destScope?.projectId
        // Only Git-synced ADRs (no Plan) are numbered per project; a Decision
        // that belongs to a Plan keeps its number (R3-N3).
        const decisionRow = await tx.decision.findFirst({
          where: { id: existing.recordId, tenantId },
          select: { planId: true },
        })
        const movingProject = Boolean(
          nextProjectId && nextProjectId !== existingOwner
        )
        const nextNumber =
          movingProject && decisionRow?.planId === null
            ? ((
                await tx.decision.aggregate({
                  where: { tenantId, projectId: nextProjectId!, planId: null },
                  _max: { number: true },
                })
              )._max.number ?? 0) + 1
            : undefined
        const decPatch: Prisma.DecisionUpdateManyMutationInput = {
          ...(nextPath !== existing.path ? { sourceRef: nextPath } : {}),
          ...(movingProject
            ? {
                projectId: nextProjectId!,
                ...(nextNumber !== undefined ? { number: nextNumber } : {}),
              }
            : {}),
        }
        if (Object.keys(decPatch).length > 0) {
          await tx.decision.updateMany({
            where: { id: existing.recordId, tenantId },
            data: { ...decPatch, updatedAt: at },
          })
        }
      }
      if (existing.kind === 'glossary') {
        const nextProjectId = destScope?.projectId ?? null
        if (existingOwner !== undefined && nextProjectId !== existingOwner) {
          await tx.glossaryTerm.updateMany({
            where: { tenantId, knowledgeSourceId: existing.id },
            data: { projectId: nextProjectId, updatedAt: at },
          })
        }
      }
      await recordKnowledgeEvent(tx, {
        tenantId,
        projectId: destScope?.projectId ?? null,
        actor,
        entityType: 'knowledge-source',
        entityId: row.id,
        eventType: 'knowledge_source.rebound',
        at,
        metadata: {
          previousRepositoryId: existing.repositoryId,
          repositoryId: targetRepositoryId,
          previousPath: existing.path,
          path: nextPath,
        },
      })
      return row
    })
    return { data: serializeSource(updated), error: null }
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { data: null, error: getError('projects/knowledge-duplicate') }
    }
    throw error
  }
}

/** Terms of a glossary file already kept in Projects, or by another file. */
async function findHeldGlossaryTerms(
  tenantId: string,
  projectId: string | null,
  glossary: { context: string; terms: { term: string }[] },
  existing: SourceRow | null
): Promise<string[]> {
  const heldTerms: string[] = []
  for (const entry of glossary.terms) {
    const held = await prisma.glossaryTerm.findFirst({
      where: {
        tenantId,
        projectId,
        context: glossary.context,
        term: { equals: entry.term, mode: 'insensitive' },
      },
      select: { id: true, source: true, knowledgeSourceId: true },
    })
    if (
      held &&
      (held.source !== 'git' ||
        held.knowledgeSourceId === null ||
        held.knowledgeSourceId !== (existing?.id ?? null))
    ) {
      heldTerms.push(entry.term)
    }
  }
  return heldTerms
}

function heldGlossaryTermsReason(heldTerms: string[]): string {
  const many = heldTerms.length !== 1
  return `The term${many ? 's' : ''} ${heldTerms.map((term) => `"${term}"`).join(', ')} already exist${many ? '' : 's'} in this context and ${many ? 'are' : 'is'} not written by this file. Rename or remove ${many ? 'them' : 'it'} in Projects first.`
}

/**
 * One-way sync of Git-owned ADRs, GLOSSARY.md, and GLOSSARY-MAP.md files from
 * a repository's default branch into 876 Projects.
 */
export async function syncKnowledgeSources(
  actor: KnowledgeActor,
  organizationId: string,
  input: KnowledgeSyncInput
): Promise<ServiceResult<KnowledgeSyncResult>> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return { data: null, error: tenant.error }
  const tenantId = tenant.tenantId

  const repo = await resolveRepositoryByRef(tenantId, input.repository)
  if (!repo) {
    return { data: null, error: getError('projects/repository-not-found') }
  }
  const repoAccess = await canAccessRepository(
    tenantId,
    repo.id,
    actor,
    'write'
  )
  if (!repoAccess.ok) {
    return {
      data: null,
      error: repoAccess.hidden
        ? getError('projects/repository-not-found')
        : repoAccess.error,
    }
  }

  let splitFromRepo: { id: string } | null = null
  if (input.splitFrom) {
    const oldRepo = await resolveRepositoryByRef(
      tenantId,
      input.splitFrom.repository
    )
    if (!oldRepo) {
      return { data: null, error: getError('projects/repository-not-found') }
    }
    const oldAccess = await canAccessRepository(
      tenantId,
      oldRepo.id,
      actor,
      'write'
    )
    if (!oldAccess.ok) {
      return {
        data: null,
        error: oldAccess.hidden
          ? getError('projects/repository-not-found')
          : oldAccess.error,
      }
    }
    if (oldRepo.id !== repo.id) {
      splitFromRepo = oldRepo
    }
  }

  let fallbackProjectId: string | null = null
  const fallbackShared = input.project?.toLowerCase() === 'shared'
  if (fallbackShared) {
    const shared = await canWriteSharedScope(tenantId, actor)
    if (!shared.ok) return { data: null, error: shared.error }
  } else if (input.project) {
    const resolved = await resolveProjectScope(
      organizationId,
      input.project,
      actor,
      'write'
    )
    if (resolved.error) return { data: null, error: resolved.error }
    fallbackProjectId = resolved.scope.projectId
  }

  const projectLinks = (await prisma.projectRepository.findMany({
    where: { tenantId, repositoryId: repo.id },
    include: {
      project: {
        select: { id: true, key: true, tenantId: true, visibility: true },
      },
    },
  })) as LinkedProject[]

  const at = toDbUnixSeconds(nowUnixSeconds())
  const commit = input.commit ?? null
  const errors: KnowledgeParseError[] = []
  const items: KnowledgeSyncItemOutcome[] = []
  const summary = {
    created: 0,
    updated: 0,
    renamed: 0,
    movedRepository: 0,
    markedMissing: 0,
    unchanged: 0,
    errors: 0,
  }

  type ValidIncoming = {
    normPath: string
    kind: 'adr' | 'glossary' | 'glossary-map'
    contentHash: string
    document: ParsedKnowledgeDocument
  }

  const validIncoming: ValidIncoming[] = []
  const erroredPaths = new Set<string>()
  const incomingPaths = new Set<string>()

  // Parse all incoming files; bad files are reported with line and reason without aborting valid files.
  // The server parses the raw content itself and checks it against the hash: a
  // caller-supplied parsed document or hash is never trusted.
  for (const file of input.files) {
    const normPath = normalizeKnowledgePath(file.path)
    if (incomingPaths.has(normPath)) {
      errors.push({
        path: normPath,
        line: 1,
        reason: `Duplicate path "${normPath}" in sync payload.`,
      })
      summary.errors += 1
      items.push({
        sourceId: null,
        path: normPath,
        previousPath: null,
        previousRepositoryId: null,
        kind: file.kind,
        action: 'error',
        recordType: null,
        recordId: null,
      })
      continue
    }
    incomingPaths.add(normPath)
    const failures: Array<{ line: number; reason: string }> = []
    let document: ParsedKnowledgeDocument | null = null
    let unreadable = false
    if (file.content !== undefined) {
      if (hashKey(file.contentHash) !== sha256Hex(file.content)) {
        failures.push({
          line: 1,
          reason: 'contentHash does not match the file content.',
        })
      } else {
        const parsed = parseKnowledgeFile(normPath, file.content, file.kind)
        if (parsed.ok) document = parsed.document
        else {
          unreadable = true
          failures.push(...parsed.errors)
        }
      }
    } else if (file.parseErrors && file.parseErrors.length > 0) {
      unreadable = true
      failures.push(...file.parseErrors)
    } else {
      failures.push({ line: 1, reason: 'The file has no content to read.' })
    }
    if (!document) {
      if (unreadable) erroredPaths.add(normPath)
      for (const err of failures) {
        errors.push({ path: normPath, line: err.line, reason: err.reason })
      }
      summary.errors += 1
      items.push({
        sourceId: null,
        path: normPath,
        previousPath: null,
        previousRepositoryId: null,
        kind: file.kind,
        action: 'error',
        recordType: null,
        recordId: null,
      })
      continue
    }

    validIncoming.push({
      normPath,
      kind: file.kind,
      contentHash: file.contentHash,
      document,
    })
  }

  // Extract project hints from any valid GLOSSARY-MAP.md in the batch.
  const mapProjectByPath = new Map<string, string | null>()
  let hasGlossaryMap = false
  for (const file of validIncoming) {
    if (file.document.kind === 'glossary-map') {
      hasGlossaryMap = true
      for (const entry of file.document.entries) {
        mapProjectByPath.set(
          normalizeKnowledgePath(entry.path),
          entry.project ?? null
        )
      }
    }
  }

  // Load existing sources in target repo (and splitFrom repo if provided).
  const targetSources = await prisma.knowledgeSource.findMany({
    where: { tenantId, repositoryId: repo.id },
    orderBy: [{ path: 'asc' }, { id: 'asc' }],
  })
  const splitSources = splitFromRepo
    ? await prisma.knowledgeSource.findMany({
        where: { tenantId, repositoryId: splitFromRepo.id },
        orderBy: [{ path: 'asc' }, { id: 'asc' }],
      })
    : []

  // Also resolve any explicit stable IDs across the tenant (for repository split via frontmatter id).
  const explicitIds = [
    ...new Set(
      validIncoming
        .map((f) => f.document.stableId)
        .filter((id): id is string => Boolean(id))
    ),
  ]
  const byExplicitId = new Map<string, SourceRow>()
  if (explicitIds.length > 0) {
    const candidates = await prisma.knowledgeSource.findMany({
      where: { tenantId, id: { in: explicitIds } },
    })
    for (const candidate of candidates) {
      if (
        candidate.repositoryId === repo.id ||
        candidate.repositoryId === splitFromRepo?.id
      ) {
        byExplicitId.set(candidate.id, candidate)
      } else {
        const access = await canAccessRepository(
          tenantId,
          candidate.repositoryId,
          actor,
          'write'
        )
        if (access.ok) {
          byExplicitId.set(candidate.id, candidate)
        }
      }
    }
  }

  const matchedSourceIds = new Set<string>()
  const targetByPath = new Map(
    targetSources.map((src) => [normalizeKnowledgePath(src.path), src])
  )

  const ctx = createScopeContext({
    organizationId,
    tenantId,
    actor,
    links: projectLinks,
    fallbackProjectId,
    fallbackShared,
    mapProjectByPath,
    hasGlossaryMap,
  })
  const knownSources = [
    ...targetSources,
    ...splitSources,
    ...byExplicitId.values(),
  ]
  const owners = await loadSourceOwners(tenantId, knownSources)
  const provenanceByDecision = await loadSourceDecisionProvenance(
    tenantId,
    knownSources
  )
  // A caller holding a worker credential for one project is refused outright
  // when any file reaches outside it; nothing is written.
  let scopeViolation = false

  // Existing files that now fail to parse become `conflict` (their records stay),
  // but only when the caller may write the scope the source belongs to.
  const repoLinksCache = new Map<string, LinkedProject[]>([
    [repo.id, projectLinks],
  ])
  const getRepoLinks = async (
    repositoryId: string
  ): Promise<LinkedProject[]> => {
    const cached = repoLinksCache.get(repositoryId)
    if (cached) return cached
    const loaded = (await prisma.projectRepository.findMany({
      where: { tenantId, repositoryId },
      include: {
        project: {
          select: { id: true, key: true, tenantId: true, visibility: true },
        },
      },
    })) as LinkedProject[]
    repoLinksCache.set(repositoryId, loaded)
    return loaded
  }

  const conflictWrites: SourceRow[] = []
  for (const badPath of erroredPaths) {
    const existing = targetByPath.get(badPath)
    if (!existing) continue
    matchedSourceIds.add(existing.id)
    const owner = owners.get(existing.id)
    const writable =
      owner !== undefined
        ? await canWriteOwner(ctx, owner)
        : (
            await canWritePathScope(
              ctx,
              existing.kind,
              existing.path,
              projectLinks
            )
          ).ok
    const pathWritable = (
      await canWritePathScope(ctx, existing.kind, badPath, projectLinks)
    ).ok
    if (!writable || !pathWritable) {
      scopeViolation = true
      continue
    }
    conflictWrites.push(existing)
    const item = items.find(
      (entry) => entry.action === 'error' && entry.path === badPath
    )
    if (item) {
      item.sourceId = existing.id
      item.recordType = existing.recordType
      item.recordId = existing.recordId
    }
  }

  const stripPrefix = normalizePrefix(input.splitFrom?.stripPrefix)
  const addPrefix = normalizePrefix(input.splitFrom?.addPrefix)
  const splitByTransformedPath = new Map<string, SourceRow>()
  for (const src of splitSources) {
    const transformed = transformSplitPath(src.path, stripPrefix, addPrefix)
    if (transformed && !splitByTransformedPath.has(transformed)) {
      splitByTransformedPath.set(transformed, src)
    }
  }

  const canWriteExistingSource = async (src: SourceRow): Promise<boolean> => {
    const owner = owners.get(src.id)
    if (owner !== undefined) {
      return canWriteOwner(ctx, owner)
    }
    const oldLinks = await getRepoLinks(src.repositoryId)
    return (await canWritePathScope(ctx, src.kind, src.path, oldLinks)).ok
  }

  // Decide target scope for every valid incoming file up front (independent of
  // matching so Pass 2 never crosses or probes projects the caller cannot write).
  const scopes = new Map<
    ValidIncoming,
    { ok: true; projectId: string | null } | { ok: false; reason: string }
  >()
  for (const file of validIncoming) {
    const doc = file.document
    const scope =
      doc.kind === 'adr'
        ? await resolveAdrScope(ctx, doc, file.normPath)
        : doc.kind === 'glossary'
          ? await resolveGlossaryScope(ctx, doc, file.normPath)
          : await resolveMapScope(ctx)
    scopes.set(file, scope)
  }

  // A front matter id repeated across files of one payload is ambiguous: every
  // such file is rejected before matching, with the same answer whether or not
  // the id exists, so repetition is never an existence oracle (R3-S2).
  const stableIdCounts = new Map<string, number>()
  for (const file of validIncoming) {
    const id = file.document.stableId
    if (id) stableIdCounts.set(id, (stableIdCounts.get(id) ?? 0) + 1)
  }
  const isRepeatedStableId = (id: string | null | undefined): boolean =>
    Boolean(id && (stableIdCounts.get(id) ?? 0) > 1)

  // Two-pass matching: exact identity/path first, then rename/split by contentHash.
  const assignments = new Map<ValidIncoming, SourceRow | null>()
  for (const file of validIncoming) {
    let matched: SourceRow | null = null
    if (isRepeatedStableId(file.document.stableId)) {
      assignments.set(file, null)
      continue
    }
    if (file.document.stableId) {
      const byId = byExplicitId.get(file.document.stableId)
      if (byId && !matchedSourceIds.has(byId.id)) {
        matched = byId
      }
    } else {
      if (splitFromRepo) {
        const bySplitPath = splitByTransformedPath.get(file.normPath)
        if (
          bySplitPath &&
          bySplitPath.kind === file.kind &&
          !matchedSourceIds.has(bySplitPath.id)
        ) {
          matched = bySplitPath
        }
      }
      if (!matched) {
        const byPath = targetByPath.get(file.normPath)
        if (byPath && !matchedSourceIds.has(byPath.id)) {
          matched = byPath
        }
      }
    }
    if (matched) {
      matchedSourceIds.add(matched.id)
    }
    assignments.set(file, matched)
  }

  // Pass 2: match moved files (renames) and split files by identical contentHash,
  // restricted strictly to sources whose scope the caller may write (S6: prevents
  // cross-project hash-rename oracles against sibling or private projects).
  const writableBySourceId = new Map<string, boolean>()
  const isSourceWritable = async (src: SourceRow): Promise<boolean> => {
    const cached = writableBySourceId.get(src.id)
    if (cached !== undefined) return cached
    const writable = await canWriteExistingSource(src)
    writableBySourceId.set(src.id, writable)
    return writable
  }
  for (const file of validIncoming) {
    if (assignments.get(file) !== null) continue
    if (file.document.stableId) continue
    const fileScope = scopes.get(file)
    if (!fileScope?.ok) continue
    let renamedCandidate: SourceRow | null = null
    for (const src of targetSources) {
      if (
        matchedSourceIds.has(src.id) ||
        incomingPaths.has(normalizeKnowledgePath(src.path)) ||
        src.kind !== file.kind ||
        hashKey(src.contentHash) !== hashKey(file.contentHash)
      ) {
        continue
      }
      if (!(await isSourceWritable(src))) continue
      renamedCandidate = src
      break
    }
    if (renamedCandidate) {
      matchedSourceIds.add(renamedCandidate.id)
      assignments.set(file, renamedCandidate)
      continue
    }
    if (splitFromRepo) {
      let splitHashCandidate: SourceRow | null = null
      for (const src of splitSources) {
        if (
          matchedSourceIds.has(src.id) ||
          src.kind !== file.kind ||
          hashKey(src.contentHash) !== hashKey(file.contentHash)
        ) {
          continue
        }
        if (!(await isSourceWritable(src))) continue
        splitHashCandidate = src
        break
      }
      if (splitHashCandidate) {
        matchedSourceIds.add(splitHashCandidate.id)
        assignments.set(file, splitHashCandidate)
      }
    }
  }

  // Validate every matched file before writing anything. Scope ownership of an
  // existing source is checked BEFORE kind mismatches so a forged frontmatter
  // ID can never disclose a private project's path, kind, or recordId (B4).
  const problems = new Map<ValidIncoming, string>()
  const redactedProblems = new Set<ValidIncoming>()
  for (const file of validIncoming) {
    const existing = assignments.get(file) ?? null
    const doc = file.document
    const scope = scopes.get(file)!
    if (!scope.ok) {
      scopeViolation = true
      redactedProblems.add(file)
      problems.set(file, scope.reason)
      continue
    }
    if (
      doc.stableId &&
      (isRepeatedStableId(doc.stableId) ||
        !byExplicitId.has(doc.stableId) ||
        existing?.id !== doc.stableId)
    ) {
      if (actor.delegatedProjectId) scopeViolation = true
      redactedProblems.add(file)
      problems.set(
        file,
        `Front matter id ${doc.stableId} does not match a knowledge source this caller can write.`
      )
      continue
    }
    if (!existing) continue
    const owner = owners.get(existing.id)
    const canWriteExisting =
      owner !== undefined
        ? owner === scope.projectId || (await canWriteOwner(ctx, owner))
        : await isSourceWritable(existing)
    if (!canWriteExisting) {
      scopeViolation = true
      redactedProblems.add(file)
      problems.set(
        file,
        doc.stableId
          ? `Front matter id ${doc.stableId} does not match a knowledge source this caller can write.`
          : 'This source belongs to a scope the caller cannot write.'
      )
      continue
    }
    if (existing.kind !== file.kind) {
      problems.set(
        file,
        `${existing.path} is tracked as a ${existing.kind} file, not a ${file.kind} file.`
      )
      continue
    }
    if (existing.recordType === 'decision' && existing.recordId) {
      const provenance = provenanceByDecision.get(existing.recordId)
      if (provenance !== undefined && provenance !== 'git') {
        problems.set(
          file,
          'This file is bound to a decision written in Projects, not in Git; sync does not take it over.'
        )
      }
    }
  }
  // A glossary file whose terms are held elsewhere fails before any source is
  // parked or moved, so a failed item can never leave a parked path behind (R3-S3).
  for (const file of validIncoming) {
    if (problems.has(file) || file.document.kind !== 'glossary') continue
    const scope = scopes.get(file)
    if (!scope?.ok) continue
    const heldTerms = await findHeldGlossaryTerms(
      tenantId,
      scope.projectId,
      file.document,
      assignments.get(file) ?? null
    )
    if (heldTerms.length > 0) {
      problems.set(file, heldGlossaryTermsReason(heldTerms))
    }
  }
  if (actor.delegatedProjectId && scopeViolation) {
    return { data: null, error: getError('projects/forbidden') }
  }

  // Detect path collisions and filename swaps before writing (S6):
  // - If file F targets path P occupied by another source O that is NOT moving
  //   elsewhere in this batch, report a clean item error instead of HTTP 500.
  // - If O IS moving to another path in this batch (e.g., swapping a.md <-> b.md),
  //   park O at a temporary unique path first so both moves commit cleanly.
  // Resolved to a fixed point: a file that fails here stops moving, so the
  // source it was going to vacate is occupied again for every other file.
  const swapParkIds = new Set<string>()
  let collisionsChanged = true
  while (collisionsChanged) {
    collisionsChanged = false
    const movingSourceNextPath = new Map<string, string>()
    for (const file of validIncoming) {
      if (problems.has(file)) continue
      const existing = assignments.get(file) ?? null
      if (
        existing &&
        existing.repositoryId === repo.id &&
        normalizeKnowledgePath(existing.path) !== file.normPath
      ) {
        movingSourceNextPath.set(existing.id, file.normPath)
      }
    }
    swapParkIds.clear()
    for (const file of validIncoming) {
      if (problems.has(file)) continue
      const existing = assignments.get(file) ?? null
      const occupant = targetByPath.get(file.normPath)
      if (!occupant || occupant.id === existing?.id) continue
      const occupantMovingTo = movingSourceNextPath.get(occupant.id)
      if (occupantMovingTo && occupantMovingTo !== file.normPath) {
        swapParkIds.add(occupant.id)
        continue
      }
      redactedProblems.add(file)
      problems.set(
        file,
        `Cannot sync ${file.normPath}: another tracked knowledge source already occupies this path.`
      )
      collisionsChanged = true
    }
  }
  for (const existing of conflictWrites) {
    if (existing.state === 'conflict') continue
    await prisma.knowledgeSource.update({
      where: { id: existing.id },
      data: { state: 'conflict', updatedAt: at },
    })
  }

  const syncedSources: SourceRow[] = []
  const syncedAdrDecisions: Array<{
    decisionId: string
    projectId: string
    adrNumber: number
    supersededByAdrNumber: number | null
  }> = []

  type SavedFileOutcome =
    | {
        kind: 'adr'
        sourceRow: SourceRow
        decisionId: string
        projectId: string
        adrNumber: number
        supersededByAdrNumber: number | null
      }
    | { kind: 'glossary'; sourceRow: SourceRow }
    | { kind: 'glossary-map'; sourceRow: SourceRow }

  const writeValidFileInTx = async (
    tx: Prisma.TransactionClient,
    file: ValidIncoming,
    existing: SourceRow | null,
    scope: { ok: true; projectId: string | null },
    isMovedRepo: boolean,
    isRenamed: boolean
  ): Promise<SavedFileOutcome> => {
    if (file.document.kind === 'adr') {
      const adr = file.document
      const projectId = scope.projectId as string
      let decisionId =
        existing?.recordType === 'decision' ? existing.recordId : null
      let existingDecision = decisionId
        ? await tx.decision.findFirst({
            where: { id: decisionId, tenantId },
          })
        : null

      if (existingDecision) {
        const textChanged =
          existingDecision.title !== adr.title ||
          existingDecision.bodyMarkdown !== adr.bodyMarkdown ||
          !sameAlternatives(existingDecision.alternatives, adr.alternatives) ||
          existingDecision.consequencesMarkdown !== adr.consequencesMarkdown
        const metaChanged =
          existingDecision.projectId !== projectId ||
          existingDecision.status !== adr.status ||
          existingDecision.category !== adr.category ||
          existingDecision.adrNumber !== adr.adrNumber ||
          existingDecision.sourceRef !== file.normPath ||
          existingDecision.provenance !== 'git'

        const movedNumber =
          existingDecision.projectId !== projectId &&
          existingDecision.planId === null
            ? ((
                await tx.decision.aggregate({
                  where: { tenantId, projectId, planId: null },
                  _max: { number: true },
                })
              )._max.number ?? 0) + 1
            : undefined

        if (textChanged) {
          const nextRevision = existingDecision.currentRevision + 1
          existingDecision = await tx.decision.update({
            where: { id: existingDecision.id },
            data: {
              projectId,
              ...(movedNumber !== undefined ? { number: movedNumber } : {}),
              title: adr.title,
              bodyMarkdown: adr.bodyMarkdown,
              category: adr.category,
              adrNumber: adr.adrNumber,
              alternatives: adr.alternatives as Prisma.InputJsonValue,
              consequencesMarkdown: adr.consequencesMarkdown,
              status: adr.status,
              provenance: 'git',
              sourceRef: file.normPath,
              currentRevision: nextRevision,
              updatedAt: at,
            },
          })
          await tx.decisionRevision.create({
            data: {
              id: generateId('decisionRevision'),
              tenantId,
              decisionId: existingDecision.id,
              revision: nextRevision,
              title: existingDecision.title,
              bodyMarkdown: existingDecision.bodyMarkdown,
              alternatives:
                existingDecision.alternatives as Prisma.InputJsonValue,
              consequencesMarkdown: existingDecision.consequencesMarkdown,
              note: commit
                ? `Synced from ${file.normPath} (${commit.slice(0, 12)})`
                : `Synced from ${file.normPath}`,
              createdByUserId: actor.userId,
              createdByExecutionId: actor.executionId,
              createdAt: at,
            },
          })
        } else if (metaChanged) {
          existingDecision = await tx.decision.update({
            where: { id: existingDecision.id },
            data: {
              projectId,
              ...(movedNumber !== undefined ? { number: movedNumber } : {}),
              category: adr.category,
              adrNumber: adr.adrNumber,
              status: adr.status,
              provenance: 'git',
              sourceRef: file.normPath,
              updatedAt: at,
            },
          })
        }
        decisionId = existingDecision.id
      } else {
        const aggregate = await tx.decision.aggregate({
          where: { tenantId, projectId, planId: null },
          _max: { number: true },
        })
        const nextNumber = (aggregate._max.number ?? 0) + 1
        const newDecisionId = generateId('decision')
        const createdDecision = await tx.decision.create({
          data: {
            id: newDecisionId,
            tenantId,
            projectId,
            number: nextNumber,
            runId: null,
            planId: null,
            phaseId: null,
            stepId: null,
            title: adr.title,
            kind: 'decision',
            createdByUserId: actor.userId,
            createdByExecutionId: actor.executionId,
            bodyMarkdown: adr.bodyMarkdown,
            category: adr.category,
            adrNumber: adr.adrNumber,
            alternatives: adr.alternatives as Prisma.InputJsonValue,
            consequencesMarkdown: adr.consequencesMarkdown,
            status: adr.status,
            decidedAt: adr.status === 'accepted' ? at : null,
            decidedByUserId: null,
            decidedByExecutionId: null,
            provenance: 'git',
            sourceRef: file.normPath,
            currentRevision: 1,
            createdAt: at,
            updatedAt: at,
          },
        })
        await tx.decisionRevision.create({
          data: {
            id: generateId('decisionRevision'),
            tenantId,
            decisionId: createdDecision.id,
            revision: 1,
            title: createdDecision.title,
            bodyMarkdown: createdDecision.bodyMarkdown,
            alternatives: createdDecision.alternatives as Prisma.InputJsonValue,
            consequencesMarkdown: createdDecision.consequencesMarkdown,
            note: commit
              ? `Synced from ${file.normPath} (${commit.slice(0, 12)})`
              : `Synced from ${file.normPath}`,
            createdByUserId: actor.userId,
            createdByExecutionId: actor.executionId,
            createdAt: at,
          },
        })
        decisionId = createdDecision.id
      }

      const sourceRow = existing
        ? await tx.knowledgeSource.update({
            where: { id: existing.id },
            data: {
              repositoryId: repo.id,
              path: file.normPath,
              kind: 'adr',
              recordType: 'decision',
              recordId: decisionId,
              contentHash: file.contentHash,
              commit,
              state: 'current',
              lastSeenAt: at,
              updatedAt: at,
            },
          })
        : await tx.knowledgeSource.create({
            data: {
              id: generateId('knowledgeSource'),
              tenantId,
              repositoryId: repo.id,
              path: file.normPath,
              kind: 'adr',
              recordType: 'decision',
              recordId: decisionId,
              contentHash: file.contentHash,
              commit,
              state: 'current',
              lastSeenAt: at,
              createdAt: at,
              updatedAt: at,
            },
          })

      await recordKnowledgeEvent(tx, {
        tenantId,
        projectId,
        actor,
        entityType: 'knowledge-source',
        entityId: sourceRow.id,
        eventType: existing
          ? isMovedRepo
            ? 'knowledge_source.rebound'
            : isRenamed
              ? 'knowledge_source.renamed'
              : 'knowledge_source.updated'
          : 'knowledge_source.created',
        at,
        metadata: {
          kind: 'adr',
          path: file.normPath,
          recordId: decisionId,
        },
      })
      return {
        kind: 'adr',
        sourceRow,
        decisionId,
        projectId,
        adrNumber: adr.adrNumber,
        supersededByAdrNumber: adr.supersededByAdrNumber,
      }
    }

    if (file.document.kind === 'glossary') {
      const glossary = file.document
      const projectId = scope.projectId
      const sourceRow = existing
        ? await tx.knowledgeSource.update({
            where: { id: existing.id },
            data: {
              repositoryId: repo.id,
              path: file.normPath,
              kind: 'glossary',
              recordType: 'glossary',
              recordId: null,
              contentHash: file.contentHash,
              commit,
              state: 'current',
              lastSeenAt: at,
              updatedAt: at,
            },
          })
        : await tx.knowledgeSource.create({
            data: {
              id: generateId('knowledgeSource'),
              tenantId,
              repositoryId: repo.id,
              path: file.normPath,
              kind: 'glossary',
              recordType: 'glossary',
              recordId: null,
              contentHash: file.contentHash,
              commit,
              state: 'current',
              lastSeenAt: at,
              createdAt: at,
              updatedAt: at,
            },
          })

      const existingTerms = await tx.glossaryTerm.findMany({
        where: { tenantId, knowledgeSourceId: sourceRow.id },
      })
      const existingByKey = new Map(
        existingTerms.map((row) => [row.term.toLowerCase(), row])
      )
      const seenTermIds = new Set<string>()
      const syncNote = commit
        ? `Synced from ${file.normPath} (${commit.slice(0, 12)})`
        : `Synced from ${file.normPath}`

      for (const entry of glossary.terms) {
        const match = existingByKey.get(entry.term.toLowerCase())
        if (match) {
          seenTermIds.add(match.id)
          const contentChanged =
            match.term !== entry.term ||
            match.definition !== entry.definition ||
            !sameStringArray(match.avoid, entry.avoid) ||
            match.context !== glossary.context ||
            match.status !== entry.status
          const metaChanged =
            match.projectId !== projectId ||
            match.source !== 'git' ||
            match.knowledgeSourceId !== sourceRow.id
          if (contentChanged) {
            await tx.glossaryTermRevision.create({
              data: {
                id: generateId('glossaryTermRevision'),
                tenantId,
                termId: match.id,
                revision: match.revision,
                term: match.term,
                definition: match.definition,
                avoid: match.avoid,
                status: match.status,
                note: syncNote,
                createdByUserId: actor.userId,
                createdByExecutionId: actor.executionId,
                createdAt: at,
              },
            })
            await tx.glossaryTerm.update({
              where: { id: match.id },
              data: {
                projectId,
                context: glossary.context,
                term: entry.term,
                definition: entry.definition,
                avoid: entry.avoid,
                status: entry.status,
                source: 'git',
                knowledgeSourceId: sourceRow.id,
                revision: match.revision + 1,
                updatedAt: at,
              },
            })
          } else if (metaChanged) {
            await tx.glossaryTerm.update({
              where: { id: match.id },
              data: {
                projectId,
                source: 'git',
                knowledgeSourceId: sourceRow.id,
                updatedAt: at,
              },
            })
          }
        } else {
          await tx.glossaryTerm.create({
            data: {
              id: generateId('glossaryTerm'),
              tenantId,
              projectId,
              context: glossary.context,
              term: entry.term,
              definition: entry.definition,
              avoid: entry.avoid,
              status: entry.status,
              source: 'git',
              knowledgeSourceId: sourceRow.id,
              revision: 1,
              createdByUserId: actor.userId,
              createdByExecutionId: actor.executionId,
              createdAt: at,
              updatedAt: at,
            },
          })
        }
      }

      // Terms removed from an existing GLOSSARY.md stay in the database as retired (history preserved).
      for (const oldTerm of existingTerms) {
        if (seenTermIds.has(oldTerm.id) || oldTerm.status === 'retired')
          continue
        await tx.glossaryTermRevision.create({
          data: {
            id: generateId('glossaryTermRevision'),
            tenantId,
            termId: oldTerm.id,
            revision: oldTerm.revision,
            term: oldTerm.term,
            definition: oldTerm.definition,
            avoid: oldTerm.avoid,
            status: oldTerm.status,
            note: `Removed from ${file.normPath}`,
            createdByUserId: actor.userId,
            createdByExecutionId: actor.executionId,
            createdAt: at,
          },
        })
        await tx.glossaryTerm.update({
          where: { id: oldTerm.id },
          data: {
            status: 'retired',
            revision: oldTerm.revision + 1,
            updatedAt: at,
          },
        })
      }

      await recordKnowledgeEvent(tx, {
        tenantId,
        projectId,
        actor,
        entityType: 'knowledge-source',
        entityId: sourceRow.id,
        eventType: existing
          ? isMovedRepo
            ? 'knowledge_source.rebound'
            : isRenamed
              ? 'knowledge_source.renamed'
              : 'knowledge_source.updated'
          : 'knowledge_source.created',
        at,
        metadata: {
          kind: 'glossary',
          path: file.normPath,
          terms: glossary.terms.length,
        },
      })
      return { kind: 'glossary', sourceRow }
    }

    // glossary-map
    const sourceRow = existing
      ? await tx.knowledgeSource.update({
          where: { id: existing.id },
          data: {
            repositoryId: repo.id,
            path: file.normPath,
            kind: 'glossary-map',
            recordType: 'glossary-map',
            recordId: null,
            contentHash: file.contentHash,
            commit,
            state: 'current',
            lastSeenAt: at,
            updatedAt: at,
          },
        })
      : await tx.knowledgeSource.create({
          data: {
            id: generateId('knowledgeSource'),
            tenantId,
            repositoryId: repo.id,
            path: file.normPath,
            kind: 'glossary-map',
            recordType: 'glossary-map',
            recordId: null,
            contentHash: file.contentHash,
            commit,
            state: 'current',
            lastSeenAt: at,
            createdAt: at,
            updatedAt: at,
          },
        })
    await recordKnowledgeEvent(tx, {
      tenantId,
      projectId: null,
      actor,
      entityType: 'knowledge-source',
      entityId: sourceRow.id,
      eventType: existing
        ? isMovedRepo
          ? 'knowledge_source.rebound'
          : isRenamed
            ? 'knowledge_source.renamed'
            : 'knowledge_source.updated'
        : 'knowledge_source.created',
      at,
      metadata: { kind: 'glossary-map', path: file.normPath },
    })
    return { kind: 'glossary-map', sourceRow }
  }

  const recordSavedOutcome = (
    file: ValidIncoming,
    existing: SourceRow | null,
    isMovedRepo: boolean,
    isRenamed: boolean,
    saved: SavedFileOutcome
  ) => {
    syncedSources.push(saved.sourceRow)
    if (saved.kind === 'adr' && saved.decisionId) {
      syncedAdrDecisions.push({
        decisionId: saved.decisionId,
        projectId: saved.projectId,
        adrNumber: saved.adrNumber,
        supersededByAdrNumber: saved.supersededByAdrNumber,
      })
    }
    const action = !existing
      ? 'created'
      : isMovedRepo
        ? 'moved-repository'
        : isRenamed
          ? 'renamed'
          : 'updated'
    if (action === 'created') summary.created += 1
    else if (action === 'moved-repository') summary.movedRepository += 1
    else if (action === 'renamed') summary.renamed += 1
    else summary.updated += 1

    items.push({
      sourceId: saved.sourceRow.id,
      path: saved.sourceRow.path,
      previousPath:
        existing && existing.path !== saved.sourceRow.path
          ? existing.path
          : null,
      previousRepositoryId: isMovedRepo ? existing!.repositoryId : null,
      kind: saved.kind,
      action,
      recordType:
        saved.kind === 'adr'
          ? 'decision'
          : saved.kind === 'glossary'
            ? 'glossary'
            : 'glossary-map',
      recordId: saved.kind === 'adr' ? saved.decisionId : null,
    })
  }

  // Park and move every file participating in a swap or chain inside ONE
  // transaction so a failure rolls back every temporary `__swap__/<id>` path
  // automatically and never strands a source in Postgres (R3-S3).
  const swapGroupFiles: ValidIncoming[] = []
  const swapOutcomes = new Map<
    ValidIncoming,
    { ok: true; saved: SavedFileOutcome } | { ok: false; reason: string }
  >()
  if (swapParkIds.size > 0) {
    const parkedPaths = new Set<string>()
    for (const id of swapParkIds) {
      const source = targetSources.find((candidate) => candidate.id === id)
      if (source) parkedPaths.add(normalizeKnowledgePath(source.path))
    }
    for (const file of validIncoming) {
      if (problems.has(file)) continue
      const existing = assignments.get(file) ?? null
      if (
        (existing && swapParkIds.has(existing.id)) ||
        parkedPaths.has(file.normPath)
      ) {
        swapGroupFiles.push(file)
      }
    }
    if (swapGroupFiles.length > 0) {
      try {
        const savedList = await prisma.$transaction(
          async (tx) => {
            for (const id of swapParkIds) {
              await tx.knowledgeSource.update({
                where: { id },
                data: { path: `__swap__/${id}`, updatedAt: at },
              })
            }
            const results: Array<{
              file: ValidIncoming
              saved: SavedFileOutcome
            }> = []
            for (const file of swapGroupFiles) {
              const existing = assignments.get(file) ?? null
              const scope = scopes.get(file)
              if (!scope?.ok) continue
              const isMovedRepo =
                existing !== null && existing.repositoryId !== repo.id
              const isRenamed =
                existing !== null &&
                !isMovedRepo &&
                normalizeKnowledgePath(existing.path) !== file.normPath
              const saved = await writeValidFileInTx(
                tx,
                file,
                existing,
                scope,
                isMovedRepo,
                isRenamed
              )
              results.push({ file, saved })
            }
            return results
          },
          { timeout: 20_000 }
        )
        for (const entry of savedList) {
          swapOutcomes.set(entry.file, { ok: true, saved: entry.saved })
        }
      } catch (error) {
        if (isUniqueViolation(error)) {
          for (const file of swapGroupFiles) {
            swapOutcomes.set(file, {
              ok: false,
              reason:
                file.kind === 'glossary'
                  ? `Cannot sync ${file.normPath}: another tracked knowledge source or term already conflicts with this file.`
                  : `Cannot sync ${file.normPath}: another tracked knowledge source already occupies this path.`,
            })
          }
        } else {
          throw error
        }
      }
    }
  }

  // Apply each matched or new valid file (preserving input order for items).
  for (const file of validIncoming) {
    const existing = assignments.get(file) ?? null
    const isMovedRepo = existing !== null && existing.repositoryId !== repo.id
    const isRenamed =
      existing !== null &&
      !isMovedRepo &&
      normalizeKnowledgePath(existing.path) !== file.normPath

    const swapResult = swapOutcomes.get(file)
    if (swapResult) {
      if (swapResult.ok) {
        recordSavedOutcome(
          file,
          existing,
          isMovedRepo,
          isRenamed,
          swapResult.saved
        )
      } else {
        errors.push({ path: file.normPath, line: 1, reason: swapResult.reason })
        summary.errors += 1
        items.push({
          sourceId: null,
          path: file.normPath,
          previousPath: null,
          previousRepositoryId: null,
          kind: file.kind,
          action: 'error',
          recordType: null,
          recordId: null,
        })
      }
      continue
    }

    const problem = problems.get(file)
    if (problem) {
      const redact = redactedProblems.has(file)
      errors.push({ path: file.normPath, line: 1, reason: problem })
      summary.errors += 1
      items.push({
        sourceId: redact ? null : (existing?.id ?? null),
        path: file.normPath,
        previousPath: redact ? null : (existing?.path ?? null),
        previousRepositoryId: redact ? null : (existing?.repositoryId ?? null),
        kind: file.kind,
        action: 'error',
        recordType: redact ? null : (existing?.recordType ?? null),
        recordId: redact ? null : (existing?.recordId ?? null),
      })
      continue
    }
    const scope = scopes.get(file)
    if (!scope?.ok) continue

    // Idempotency fast-path: syncing identical content on the same repo & path changes nothing.
    if (
      existing &&
      !isMovedRepo &&
      !isRenamed &&
      hashKey(existing.contentHash) === hashKey(file.contentHash) &&
      existing.state === 'current' &&
      (file.kind !== 'adr' || existing.recordId !== null)
    ) {
      syncedSources.push(existing)
      if (
        file.document.kind === 'adr' &&
        existing.recordId &&
        file.document.supersededByAdrNumber !== null
      ) {
        // Re-check late-arriving `superseded by ADR-NNNN` links even when the
        // superseded ADR file itself did not change (S6).
        syncedAdrDecisions.push({
          decisionId: existing.recordId,
          projectId: scope.projectId as string,
          adrNumber: file.document.adrNumber,
          supersededByAdrNumber: file.document.supersededByAdrNumber,
        })
      }
      summary.unchanged += 1
      items.push({
        sourceId: existing.id,
        path: existing.path,
        previousPath: null,
        previousRepositoryId: null,
        kind: file.kind,
        action: 'unchanged',
        recordType: existing.recordType,
        recordId: existing.recordId,
      })
      continue
    }

    let saved: SavedFileOutcome
    try {
      saved = await prisma.$transaction((tx) =>
        writeValidFileInTx(tx, file, existing, scope, isMovedRepo, isRenamed)
      )
    } catch (error) {
      if (isUniqueViolation(error)) {
        errors.push({
          path: file.normPath,
          line: 1,
          reason:
            file.kind === 'glossary'
              ? `Cannot sync ${file.normPath}: another tracked knowledge source or term already conflicts with this file.`
              : `Cannot sync ${file.normPath}: another tracked knowledge source already occupies this path.`,
        })
        summary.errors += 1
        items.push({
          sourceId: null,
          path: file.normPath,
          previousPath: null,
          previousRepositoryId: null,
          kind: file.kind,
          action: 'error',
          recordType: null,
          recordId: null,
        })
        continue
      }
      throw error
    }

    recordSavedOutcome(file, existing, isMovedRepo, isRenamed, saved)
  }

  // Link supersededById for ADRs that declared `status: superseded by ADR-NNNN`.
  for (const adr of syncedAdrDecisions) {
    if (adr.supersededByAdrNumber === null) continue
    const target = syncedAdrDecisions.find(
      (candidate) =>
        candidate.projectId === adr.projectId &&
        candidate.adrNumber === adr.supersededByAdrNumber
    )
    const targetId =
      target?.decisionId ??
      (
        await prisma.decision.findFirst({
          where: {
            tenantId,
            projectId: adr.projectId,
            adrNumber: adr.supersededByAdrNumber,
          },
          select: { id: true },
        })
      )?.id ??
      null
    if (targetId && targetId !== adr.decisionId) {
      const currentDecision = await prisma.decision.findFirst({
        where: { id: adr.decisionId, tenantId },
        select: { supersededById: true },
      })
      if (currentDecision && currentDecision.supersededById !== targetId) {
        await prisma.decision.updateMany({
          where: { id: adr.decisionId, tenantId },
          data: { supersededById: targetId },
        })
      }
    }
  }

  // Only a complete file list can say a tracked file is gone, and only for
  // sources whose scope the caller may write; their records are kept.
  for (const src of input.complete ? targetSources : []) {
    if (matchedSourceIds.has(src.id)) continue
    const owner = owners.get(src.id)
    const writable =
      owner !== undefined
        ? await canWriteOwner(ctx, owner)
        : (await canWritePathScope(ctx, src.kind, src.path, projectLinks)).ok
    if (!writable) continue
    if (src.state !== 'missing') {
      const marked = await prisma.$transaction(async (tx) => {
        const updated = await tx.knowledgeSource.update({
          where: { id: src.id },
          data: { state: 'missing', updatedAt: at },
        })
        await recordKnowledgeEvent(tx, {
          tenantId,
          projectId: null,
          actor,
          entityType: 'knowledge-source',
          entityId: updated.id,
          eventType: 'knowledge_source.missing',
          at,
          metadata: { kind: updated.kind, path: updated.path },
        })
        return updated
      })
      syncedSources.push(marked)
      summary.markedMissing += 1
      items.push({
        sourceId: marked.id,
        path: marked.path,
        previousPath: null,
        previousRepositoryId: null,
        kind: marked.kind as KnowledgeSource['kind'],
        action: 'missing',
        recordType: marked.recordType,
        recordId: marked.recordId,
      })
    } else {
      syncedSources.push(src)
      summary.unchanged += 1
      items.push({
        sourceId: src.id,
        path: src.path,
        previousPath: null,
        previousRepositoryId: null,
        kind: src.kind as KnowledgeSource['kind'],
        action: 'unchanged',
        recordType: src.recordType,
        recordId: src.recordId,
      })
    }
  }

  return {
    data: {
      object: 'projects.knowledge-sync-result',
      repositoryId: repo.id,
      commit,
      summary,
      items,
      sources: syncedSources.map(serializeSource),
      errors,
    },
    error: null,
  }
}

async function repositoryLinkedToProject(
  tenantId: string,
  repositoryRef: unknown,
  projectId: string
): Promise<boolean> {
  if (typeof repositoryRef !== 'string' || !repositoryRef.trim()) return false
  const repo = await resolveRepositoryByRef(tenantId, repositoryRef)
  if (!repo) return false
  const link = await prisma.projectRepository.findFirst({
    where: { tenantId, repositoryId: repo.id, projectId },
    select: { id: true },
  })
  return link !== null
}

/**
 * Worker authorization for `POST /knowledge-sources/sync`: every field that
 * names a repository or a project must belong to the worker's project, and
 * every file must carry raw content (or the parse errors the CLI saw), never a
 * document the caller parsed itself. Which project each file belongs to is
 * decided by `syncKnowledgeSources`, which refuses the whole request when a
 * worker's file reaches outside its project.
 */
export async function isKnowledgeSyncInProject(
  organizationId: string,
  projectId: string,
  body: Record<string, unknown>
): Promise<boolean> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return false
  if (
    !(await repositoryLinkedToProject(
      tenant.tenantId,
      body.repository,
      projectId
    ))
  )
    return false
  const splitFrom = body.splitFrom
  if (splitFrom !== undefined && splitFrom !== null) {
    if (typeof splitFrom !== 'object') return false
    if (
      !(await repositoryLinkedToProject(
        tenant.tenantId,
        (splitFrom as Record<string, unknown>).repository,
        projectId
      ))
    )
      return false
  }
  if (body.project !== undefined && body.project !== null) {
    if (typeof body.project !== 'string') return false
    if (body.project.trim().toLowerCase() === 'shared') return false
    const resolved = await resolveProjectScope(
      organizationId,
      body.project,
      {
        kind: 'agent',
        userId: null,
        executionId: null,
        delegatedProjectId: projectId,
      },
      'write'
    )
    if (resolved.error || resolved.scope.projectId !== projectId) return false
  }
  if (!Array.isArray(body.files)) return false
  return body.files.every((file) => {
    if (!file || typeof file !== 'object') return false
    const entry = file as Record<string, unknown>
    if ('parsed' in entry) return false
    if (entry.kind === 'glossary-map') return false
    return (
      typeof entry.content === 'string' ||
      (Array.isArray(entry.parseErrors) && entry.parseErrors.length > 0)
    )
  })
}

/**
 * Worker authorization for `PATCH /knowledge-sources/:id`: the source, its
 * record, the target repository, and the target path all belong to the
 * worker's project (never shared scope or another project).
 */
export async function isKnowledgeRebindInProject(
  organizationId: string,
  projectId: string,
  sourceId: string,
  body: Record<string, unknown>
): Promise<boolean> {
  const tenant = await resolveTenantId(organizationId)
  if (tenant.error) return false
  const source = await prisma.knowledgeSource.findFirst({
    where: { id: sourceId, tenantId: tenant.tenantId },
  })
  if (!source) return false
  if (source.kind === 'glossary-map') return false
  if (
    !(await repositoryLinkedToProject(
      tenant.tenantId,
      source.repositoryId,
      projectId
    ))
  )
    return false
  const owners = await loadSourceOwners(tenant.tenantId, [source])
  const owner = owners.get(source.id)
  if (owner !== undefined) {
    if (owner !== projectId) return false
  } else {
    const sourceLinks = (await prisma.projectRepository.findMany({
      where: { tenantId: tenant.tenantId, repositoryId: source.repositoryId },
      include: {
        project: {
          select: { id: true, key: true, tenantId: true, visibility: true },
        },
      },
    })) as LinkedProject[]
    const inferred = resolvePathScopeForRepository(
      source.kind,
      source.path,
      sourceLinks
    )
    if (!inferred || inferred.projectId !== projectId) return false
  }
  let targetRepoId = source.repositoryId
  if (body.repositoryId !== undefined) {
    if (typeof body.repositoryId !== 'string' || !body.repositoryId.trim())
      return false
    const targetRepo = await resolveRepositoryByRef(
      tenant.tenantId,
      body.repositoryId
    )
    if (!targetRepo) return false
    const linked = await prisma.projectRepository.findFirst({
      where: {
        tenantId: tenant.tenantId,
        repositoryId: targetRepo.id,
        projectId,
      },
      select: { id: true },
    })
    if (!linked) return false
    targetRepoId = targetRepo.id
  }
  const nextPath =
    typeof body.path === 'string' && body.path.trim()
      ? normalizeKnowledgePath(body.path)
      : source.path
  const targetLinks = (await prisma.projectRepository.findMany({
    where: { tenantId: tenant.tenantId, repositoryId: targetRepoId },
    include: {
      project: {
        select: { id: true, key: true, tenantId: true, visibility: true },
      },
    },
  })) as LinkedProject[]
  const dest = resolvePathScopeForRepository(source.kind, nextPath, targetLinks)
  return dest !== null && dest.projectId === projectId
}
