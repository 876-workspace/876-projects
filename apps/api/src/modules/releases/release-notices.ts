import { prisma } from '../../db/index.js'
import { resolveForProject } from '../preferences/index.js'
import { activeFreeze } from './release-freeze.js'
import type { ReleaseUnitRow } from './releases.serializers.js'

export const REQUIRE_CHANGESET_ON_EXECUTION_KEY =
  'releases.requireChangesetOnExecution'

export type ReleaseChangesetNotice = {
  releaseUnitId: string
  unit: string
  fileCount: number
  required: boolean
  message: string
}

function normalizePath(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^(?:\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
}

function isChangesetPath(path: string): boolean {
  const norm = normalizePath(path)
  return /(?:^|\/)\.changeset\/(?!README\.md$)[^/]+\.md$/i.test(norm)
}

function matchLength(sourcePath: string, changedPath: string): number | null {
  const source = normalizePath(sourcePath)
  if (!source || source === '.') return 0
  if (changedPath === source || changedPath.startsWith(`${source}/`)) {
    return source.length
  }
  return null
}

function unitLabel(
  unit: Pick<ReleaseUnitRow, 'packageName' | 'tagPrefix'>
): string {
  return unit.packageName || unit.tagPrefix
}

/**
 * Computes non-blocking notices for changed paths touching release units without a
 * changeset file or Execution-linked ChangeEntry (I41).
 */
export async function missingChangesetNotices(input: {
  organizationId: string
  tenantId: string
  projectId: string
  repositoryId?: string | null
  executionId?: string | null
  changedPaths: string[]
}): Promise<{ notices: ReleaseChangesetNotice[]; required: boolean }> {
  if (input.changedPaths.length === 0) return { notices: [], required: false }
  if (input.changedPaths.some(isChangesetPath)) {
    return { notices: [], required: false }
  }

  let units: Array<
    Pick<
      ReleaseUnitRow,
      'id' | 'tagPrefix' | 'packageName' | 'sourcePath' | 'repositoryId'
    >
  > = []
  try {
    if (!prisma.releaseUnit?.findMany) return { notices: [], required: false }
    units = await prisma.releaseUnit.findMany({
      where: { tenantId: input.tenantId, projectId: input.projectId },
      select: {
        id: true,
        tagPrefix: true,
        packageName: true,
        sourcePath: true,
        repositoryId: true,
      },
      orderBy: [{ tagPrefix: 'asc' }, { id: 'asc' }],
      take: 200,
    })
  } catch {
    return { notices: [], required: false }
  }

  const eligible = units.filter(
    (unit) =>
      unit.sourcePath?.trim() &&
      (!input.repositoryId ||
        !unit.repositoryId ||
        unit.repositoryId === input.repositoryId)
  )
  if (eligible.length === 0) return { notices: [], required: false }

  const filesByUnit = new Map<
    string,
    { unit: (typeof eligible)[number]; paths: Set<string> }
  >()
  for (const rawPath of input.changedPaths) {
    const normPath = normalizePath(rawPath)
    if (!normPath) continue
    let bestLength = -1
    let winners: Array<(typeof eligible)[number]> = []
    for (const unit of eligible) {
      const len = matchLength(unit.sourcePath!, normPath)
      if (len === null) continue
      if (len > bestLength) {
        bestLength = len
        winners = [unit]
      } else if (len === bestLength) {
        winners.push(unit)
      }
    }
    for (const winner of winners) {
      const bucket = filesByUnit.get(winner.id) ?? {
        unit: winner,
        paths: new Set<string>(),
      }
      bucket.paths.add(normPath)
      filesByUnit.set(winner.id, bucket)
    }
  }
  if (filesByUnit.size === 0) return { notices: [], required: false }

  const coveredUnitIds = new Set<string>()
  if (input.executionId && prisma.changeEntry?.findMany) {
    try {
      const existing = await prisma.changeEntry.findMany({
        where: {
          tenantId: input.tenantId,
          executionId: input.executionId,
          releaseUnitId: { in: [...filesByUnit.keys()] },
        },
        select: { releaseUnitId: true },
        take: 200,
      })
      for (const row of existing) coveredUnitIds.add(row.releaseUnitId)
    } catch {
      // Best-effort check; never blocks caller.
    }
  }

  const missingUnits = [...filesByUnit.values()].filter(
    ({ unit }) => !coveredUnitIds.has(unit.id)
  )
  if (missingUnits.length === 0) return { notices: [], required: false }

  const settings = await resolveForProject(
    input.organizationId,
    input.projectId,
    [REQUIRE_CHANGESET_ON_EXECUTION_KEY]
  )
  // The notice goes out either way; the flag only changes how it is shown.
  const required = settings.data?.[0]?.value === true

  const notices: ReleaseChangesetNotice[] = missingUnits.map(
    ({ unit, paths }) => {
      const label = unitLabel(unit)
      const n = paths.size
      return {
        releaseUnitId: unit.id,
        unit: label,
        fileCount: n,
        required,
        message: `Release note missing: you changed ${label} (${n} files) without a changeset. Add one with \`pnpm changeset\`, or call projects_write resource change_entry action create. Skip this for tests, docs or refactors with no visible effect.`,
      }
    }
  )

  return { notices, required }
}

function freezeClauseDate(until?: number): string {
  if (until === undefined) return 'further notice'
  return new Date(until * 1000).toISOString().slice(0, 10)
}

/**
 * Formats a single-line release status summary for `projects_context` when a
 * project has a candidate release, active deploy freeze, or open adoption Issue (I42).
 */
export async function releaseStateLine(
  organizationId: string,
  tenantId: string,
  projectId: string
): Promise<string | null> {
  const clauses: string[] = []

  try {
    if (prisma.release?.findMany) {
      const candidates = await prisma.release.findMany({
        where: { tenantId, projectId, status: 'candidate' },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 5,
        include: {
          releaseUnit: { select: { tagPrefix: true, packageName: true } },
        },
      })
      if (candidates.length === 1) {
        const c = candidates[0]!
        clauses.push(
          `${unitLabel(c.releaseUnit)} ${c.version} is a candidate awaiting publish`
        )
      } else if (candidates.length > 1) {
        const list = candidates
          .map((c) => `${unitLabel(c.releaseUnit)} ${c.version}`)
          .join(', ')
        clauses.push(`${list} are candidates awaiting publish`)
      }
    }
  } catch {
    // Best-effort guidance enrichment.
  }

  try {
    const active = await activeFreeze(organizationId, projectId)
    if (active.error !== null)
      clauses.push('the deploy freeze setting could not be read')
    const freeze = active.data
    if (freeze) {
      const date = freezeClauseDate(freeze.until)
      clauses.push(
        freeze.reason
          ? `deploy freeze until ${date} (${freeze.reason.replace(/[\r\n]+/g, ' ').trim()})`
          : `deploy freeze until ${date}`
      )
    }
  } catch {
    // Best-effort guidance enrichment.
  }

  try {
    if (prisma.workItemDevelopmentLink?.findMany) {
      const links = await prisma.workItemDevelopmentLink.findMany({
        where: {
          tenantId,
          kind: 'adoption',
          workItem: {
            projectId,
            deletedAt: null,
            completedAt: null,
            canceledAt: null,
          },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 5,
        select: {
          externalId: true,
          metadata: true,
          workItem: { select: { identifier: true, title: true } },
        },
      })
      const producerIds = [
        ...new Set(
          links
            .map((link) => link.externalId.split(':')[2])
            .filter((id): id is string => Boolean(id))
        ),
      ]
      const producers =
        producerIds.length > 0 && prisma.releaseUnit?.findMany
          ? await prisma.releaseUnit.findMany({
              where: { tenantId, id: { in: producerIds } },
              select: { id: true, tagPrefix: true, packageName: true },
            })
          : []
      const producerById = new Map(producers.map((u) => [u.id, unitLabel(u)]))
      for (const link of links) {
        const producerId = link.externalId.split(':')[2]
        const producer = producerId ? producerById.get(producerId) : undefined
        const version =
          (link.metadata as { targetVersion?: string } | null)?.targetVersion ??
          null
        const targetText =
          producer && version
            ? `${producer} ${version}`
            : link.workItem.title.replace(/^Adopt\s+/i, '').trim()
        clauses.push(`adopt ${targetText} (${link.workItem.identifier})`)
      }
    }
  } catch {
    // Best-effort guidance enrichment.
  }

  if (clauses.length === 0) return null
  return `Releases: ${clauses.join('; ')}.`.replace(/[\r\n]+/g, ' ')
}
