import { issueFilterError } from '@876/projects/contracts'
import {
  issueViews,
  type ViewFilterNode,
  type ViewGroup,
} from '@876/projects/views'

import { prisma } from '../../db/index.js'
import { ENTITY_PREFIXES } from '../../platform/ids.js'
import type { IssueReadScope } from './issue-view-reads.js'
import { buildWhereClause } from './issues.repository.js'

export class InvalidIssueFilter extends Error {}

/** The fields that point at records, and how each record's ID starts. */
const ID_PREFIXES = {
  status: ENTITY_PREFIXES.workflowState,
  type: ENTITY_PREFIXES.workItemType,
  team: ENTITY_PREFIXES.team,
  label: ENTITY_PREFIXES.label,
  goal: ENTITY_PREFIXES.goal,
  cycle: ENTITY_PREFIXES.cycle,
  release: ENTITY_PREFIXES.release,
  parent: ENTITY_PREFIXES.issue,
} as const

type ReferenceField = keyof typeof ID_PREFIXES

type Choice = {
  id: string
  name: string
  key?: string
  active?: boolean
  /** An archived record still resolves, but is not offered as a valid value. */
  archivedAt?: bigint | null
}

const isReference = (field: string): field is ReferenceField =>
  Object.hasOwn(ID_PREFIXES, field)

/** The records of one field that the caller may read. */
async function choicesFor(
  tenantId: string,
  scope: IssueReadScope,
  field: ReferenceField,
  terms: string[]
): Promise<Choice[]> {
  const projects = scope.readableProjectIds
    ? { in: [...scope.readableProjectIds] }
    : undefined
  const teams = scope.readableTeamIds
    ? { in: [...scope.readableTeamIds] }
    : undefined
  const byName = { id: true, name: true }
  const byKey = { ...byName, key: true }
  const teamScope = teams ? { OR: [{ teamId: null }, { teamId: teams }] } : {}

  switch (field) {
    case 'status':
      return prisma.workflowState.findMany({
        where: { tenantId, ...teamScope },
        select: { ...byKey, archivedAt: true },
      })
    case 'type':
      return prisma.workItemType.findMany({
        where: { tenantId },
        select: { ...byKey, archivedAt: true },
      })
    case 'team':
      return prisma.team.findMany({
        where: { tenantId, id: teams },
        select: byKey,
      })
    case 'label':
      return prisma.label.findMany({
        where: { tenantId },
        select: { ...byName, archivedAt: true },
      })
    case 'goal':
      return prisma.goal.findMany({
        where: { tenantId, deletedAt: null, projectId: projects },
        select: byKey,
      })
    case 'release': {
      const rows = await prisma.release.findMany({
        where: { tenantId, projectId: projects },
        select: { ...byName, version: true },
      })
      return rows.map((row) => ({ ...row, key: row.version }))
    }
    case 'cycle': {
      const now = BigInt(Math.floor(Date.now() / 1000))
      const rows = await prisma.cycle.findMany({
        where: {
          tenantId,
          deletedAt: null,
          AND: [
            teamScope,
            ...(projects
              ? [{ OR: [{ projectId: null }, { projectId: projects }] }]
              : []),
          ],
        },
        select: {
          ...byName,
          number: true,
          startsAt: true,
          endsAt: true,
          completedAt: true,
        },
      })
      return rows.map((row) => ({
        ...row,
        key: String(row.number),
        active:
          row.startsAt <= now && now < row.endsAt && row.completedAt === null,
      }))
    }
    case 'parent': {
      // Only what grants access: a list's own ID subset does not limit parents.
      const where = buildWhereClause(tenantId, {
        readableProjectIds: scope.readableProjectIds,
        readableTeamIds: scope.readableTeamIds,
        allowUnassignedWorkspace: scope.allowUnassignedWorkspace,
        requireTeam: scope.requireTeam,
        includeArchived: true,
      })
      const identifiers = terms.map((term) => term.toUpperCase())
      const rows = await prisma.issue.findMany({
        where: { AND: [where, { identifier: { in: identifiers } }] },
        select: { id: true, identifier: true },
      })
      return rows.map((row) => ({ id: row.id, name: row.identifier }))
    }
  }
}

/**
 * Resolve caller-provided names before the normal view compiler sees the tree.
 * IDs pass through untouched: the list itself already limits what they reach.
 */
export async function resolveIssueReferences(
  tenantId: string,
  scope: IssueReadScope,
  filter: ViewGroup
) {
  const cache = new Map<ReferenceField, Promise<Choice[]>>()

  async function visit(node: ViewFilterNode): Promise<void> {
    if ('logic' in node) {
      for (const child of node.conditions) await visit(child)
      return
    }
    const { field, value } = node
    if (!Array.isArray(value) || !value.every((v) => typeof v === 'string'))
      return
    const terms = value as string[]
    if (field === 'assignee' || field === 'creator') {
      if (terms.includes('current-user'))
        throw new InvalidIssueFilter('Use me for the current user.')
      return
    }
    if (!isReference(field)) return
    const isId = (term: string) => term.startsWith(ID_PREFIXES[field])
    const names = terms.filter((term) => !isId(term))
    if (!names.length) return

    // Parents are looked up by name; every other field is read once, whole.
    if (field === 'parent' || !cache.has(field))
      cache.set(field, choicesFor(tenantId, scope, field, names))
    const choices = await cache.get(field)!

    const resolved = terms.flatMap((term) => {
      if (isId(term)) return [term]
      const wanted = term.toLowerCase()
      const matches =
        field === 'cycle' && wanted === 'active'
          ? choices.filter((row) => row.active)
          : choices.filter((row) =>
              [row.id, row.key, row.name].some(
                (alias) => alias?.toLowerCase() === wanted
              )
            )
      if (!matches.length) {
        // The matched parents are other records, not the valid values.
        const offered =
          field === 'parent' ? [] : choices.filter((row) => !row.archivedAt)
        const values = offered.flatMap((row) => [row.key ?? row.id, row.name])
        const options = [...new Set(values)].slice(0, 100)
        throw new InvalidIssueFilter(
          issueFilterError(field, term, options).message
        )
      }
      return matches.map((row) =>
        field === 'type' || field === 'status' ? row.key! : row.id
      )
    })
    node.value = [...new Set(resolved)]
  }

  await visit(filter)
}

/** The `system:` or `saved:` reference for a view given by ID or name. */
export async function issueViewRef(
  tenantId: string,
  ref: string,
  read: (id: string) => Promise<unknown>
) {
  if (ref.startsWith('system:') || ref.startsWith('saved:')) return ref
  const system = issueViews.systemViews.find((view) =>
    [view.id, view.label].some(
      (name) => name.toLowerCase() === ref.toLowerCase()
    )
  )
  if (system) return 'system:' + system.id
  const rows = await prisma.projectsListView.findMany({
    where: {
      tenantId,
      resourceKey: issueViews.resource,
      OR: [{ id: ref }, { name: ref }],
    },
    select: { id: true },
  })
  const visible: string[] = []
  for (const row of rows) if (await read(row.id)) visible.push(row.id)
  if (visible.length !== 1)
    throw new InvalidIssueFilter(
      issueFilterError(
        'view',
        ref,
        issueViews.systemViews.map((view) => view.id)
      ).message
    )
  return 'saved:' + visible[0]
}
