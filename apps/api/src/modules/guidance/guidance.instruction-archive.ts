import { createHash } from 'node:crypto'
import { prisma } from '../../db/index.js'
import {
  guidanceApplicabilitySchema,
  type InstructionArchiveInput,
  type InstructionArchiveResult,
} from '@876/projects/guidance'
import { resolveEnabledTenant } from '../delivery/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as repository from './guidance.repository.js'

export type GuidanceActor = repository.GuidanceActor

export function instructionMirrorSlug(path: string): string {
  const withoutMd = path.replace(/\.md$/i, '')
  const lower = withoutMd.toLowerCase()
  const sanitized = lower.replace(/[^a-z0-9/._-]/g, '-')
  const cleanPath = sanitized.replace(/^\/+/, '').replace(/\/+$/, '')
  return `mirror/${cleanPath}`
}

export function instructionKind(path: string): 'core' | 'rule' | 'skill' {
  const norm = path.replace(/\\/g, '/')
  const base = norm.split('/').pop()?.toUpperCase()
  if (base === 'CLAUDE.MD' || base === 'AGENTS.MD' || base === 'GEMINI.MD') {
    return 'core'
  }
  if (norm.startsWith('.agents/rules/') || norm.includes('/.agents/rules/')) {
    return 'rule'
  }
  if (norm.startsWith('.agents/skills/') || norm.includes('/.agents/skills/')) {
    return 'skill'
  }
  return 'rule'
}

export function normalizeRemoteUrl(url: string): string {
  let value = url
    .trim()
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  const ssh = /^[\w.-]+@([^:]+):(.+)$/.exec(value)
  if (ssh) value = `${ssh[1]}/${ssh[2]}`
  value = value.replace(/^[a-z+]+:\/\//i, '').replace(/^[^@/]+@/, '')
  const [host, ...rest] = value.split('/')
  return [host!.toLowerCase(), ...rest].join('/')
}

export async function resolveRepository(
  tenantId: string,
  projectId: string,
  input: { repositoryId?: string; remoteUrl?: string }
): Promise<string | null> {
  if (input.repositoryId) {
    const repo = await prisma.repository.findFirst({
      where: { id: input.repositoryId, tenantId },
      select: { id: true },
    })
    if (repo) return repo.id
  }
  if (input.remoteUrl) {
    const normalized = normalizeRemoteUrl(input.remoteUrl)
    const repos = await prisma.repository.findMany({
      where: { tenantId, url: { not: null } },
      select: { id: true, url: true },
    })
    const matched = repos.find(
      (r) => r.url && normalizeRemoteUrl(r.url) === normalized
    )
    if (matched) return matched.id
  }
  const projectRepos = await prisma.projectRepository.findMany({
    where: { tenantId, projectId },
    select: { repositoryId: true },
  })
  if (projectRepos.length === 1 && projectRepos[0]) {
    return projectRepos[0].repositoryId
  }
  return null
}

export function extractCardSummary(
  content: string,
  fallbackPath: string
): string {
  const paragraphs = content
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
  const firstParagraph = paragraphs[0] || fallbackPath
  const words = firstParagraph.split(/\s+/).filter(Boolean)
  const sliced = words.slice(0, 100)
  return sliced.join(' ') || fallbackPath
}

export async function archiveInstructions(
  organizationId: string,
  projectIdOrKey: string,
  body: InstructionArchiveInput,
  actor: GuidanceActor
): Promise<InstructionArchiveResult | ProjectsError> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error

  const project = await prisma.project.findFirst({
    where: {
      tenantId: tenant.data.id,
      OR: [{ id: projectIdOrKey }, { key: projectIdOrKey }],
    },
    select: { id: true },
  })
  if (!project) {
    return getError('projects/guidance-scope-invalid', {
      details: { reason: 'Project does not belong to this organization' },
    })
  }
  const projectId = project.id
  const belongs = await repository.projectBelongsToTenant(
    tenant.data.id,
    projectId
  )
  if (!belongs) {
    return getError('projects/guidance-scope-invalid', {
      details: { reason: 'Project does not belong to this organization' },
    })
  }

  const sourceRepositoryId = await resolveRepository(
    tenant.data.id,
    projectId,
    body
  )

  let archived = 0
  let updated = 0
  let unchanged = 0
  const skipped: Array<{ path: string; reason: string }> = []
  const now = Math.floor(Date.now() / 1000)

  for (const file of body.files) {
    if (file.content.trim().length === 0) {
      skipped.push({ path: file.path, reason: 'empty' })
      continue
    }

    const checksum = createHash('sha256')
      .update(file.content, 'utf8')
      .digest('hex')
    const slug = instructionMirrorSlug(file.path)
    const kind = instructionKind(file.path)
    const existing = await repository.retrieveExact(
      organizationId,
      slug,
      'project',
      projectId
    )

    if (!existing) {
      const created = await repository.create(
        {
          slug,
          name: file.path,
          description: `Mirrored from ${file.path}`,
          kind,
          scopeType: 'project',
          scopeId: projectId,
          ownerType: 'organization',
          ownerId: organizationId,
          organizationId,
          sourceMode: 'mirrored',
          sourceRepositoryId,
          sourcePath: file.path,
          sourceRevision: body.revision,
          sourceChecksum: checksum,
          sourceSyncedAt: now,
        },
        actor
      )
      const summary = extractCardSummary(file.content, file.path)
      await repository.draft(
        created.id,
        {
          bodyMarkdown: file.content,
          card: { summary, rules: [] },
          applicability: guidanceApplicabilitySchema.parse({}),
          enforcement: 'optional',
          changeSummary: `Mirror ${file.path} at ${body.revision.slice(0, 7)}`,
        },
        actor,
        'api'
      )
      archived++
    } else if (existing.sourceChecksum === checksum) {
      await repository.updateSource(existing.id, {
        sourceRevision: body.revision,
        sourceSyncedAt: now,
      })
      unchanged++
    } else {
      const summary = extractCardSummary(file.content, file.path)
      await repository.draft(
        existing.id,
        {
          bodyMarkdown: file.content,
          card: { summary, rules: [] },
          applicability: guidanceApplicabilitySchema.parse({}),
          enforcement: 'optional',
          changeSummary: `Mirror ${file.path} at ${body.revision.slice(0, 7)}`,
        },
        actor,
        'api'
      )
      await repository.updateSource(existing.id, {
        sourceRevision: body.revision,
        sourceChecksum: checksum,
        sourceSyncedAt: now,
      })
      updated++
    }
  }

  return {
    archived,
    updated,
    unchanged,
    skipped,
  }
}
