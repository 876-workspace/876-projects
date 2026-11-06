import type { SerializedTeam } from '@876/projects/teams'

import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as labels from '../labels/index.js'
import * as projects from '../projects/index.js'
import * as teams from '../teams/index.js'
import * as workStructure from '../work-structure/index.js'
import { forbidden } from './linear-compat.errors.js'

type CycleNode = NonNullable<
  Awaited<ReturnType<typeof workStructure.cycles.listCycles>>['data']
>[number]
type LabelNode = NonNullable<
  Awaited<ReturnType<typeof labels.list>>['data']
>[number]
type StateNode = ReturnType<typeof workStructure.serializeWorkflowState>
export type IssueNode = NonNullable<
  Awaited<ReturnType<typeof issues.retrieve>>['data']
>
export type CommentNode = NonNullable<
  Awaited<ReturnType<typeof comments.list>>['data']
>['items'][number]

export type CredentialIdentity = {
  organizationId: string
  tenantId: string
  clientId: string
  clientName: string
  scopes: readonly string[]
}

const LOAD_CAP = 2000

function once<T>(load: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined
  return () => (pending ??= load())
}

/**
 * Per-request context. The acting identity is the credential only. Loaders
 * dedupe and share tenant-wide reads across a whole request, so related
 * objects never cost one query per node.
 */
export function createContext(identity: CredentialIdentity) {
  const { organizationId, tenantId } = identity

  const loadTeams = once(() => teams.listIntegrationVisibleTeams(tenantId))
  const loadProjects = once(async () => {
    const all: NonNullable<Awaited<ReturnType<typeof projects.list>>['data']>['items'] = []
    let cursor: string | undefined
    while (all.length < LOAD_CAP) {
      const page = await projects.list(organizationId, {
        limit: 100,
        ...(cursor ? { starting_after: cursor } : {}),
      })
      if (!page.data) break
      all.push(...page.data.items)
      const last = page.data.items[page.data.items.length - 1]
      if (!page.data.hasMore || !last) break
      cursor = last.id
    }
    return all
  })
  const loadCycles = once(async () => {
    const result = await workStructure.cycles.listCycles(organizationId)
    return (result.data ?? []) as CycleNode[]
  })
  const loadLabels = once(async () => {
    const result = await labels.list(organizationId)
    return (result.data ?? []) as LabelNode[]
  })
  const loadStates = once(async () => {
    const visible = await loadTeams()
    const sets = await Promise.all([
      workStructure.listEffectiveWorkflowStates(tenantId),
      ...visible.map((team) =>
        workStructure.listEffectiveWorkflowStates(tenantId, team.id)
      ),
    ])
    const byId = new Map<string, StateNode>()
    for (const rows of sets)
      for (const row of rows)
        if (row.archivedAt === null || row.archivedAt === undefined)
          byId.set(row.id, workStructure.serializeWorkflowState(row))
    return [...byId.values()]
  })

  const issueCache = new Map<string, Promise<IssueNode | null>>()

  async function readableTeamIds(): Promise<string[]> {
    return (await loadTeams()).map((team: SerializedTeam) => team.id)
  }

  async function loadIssue(ref: string): Promise<IssueNode | null> {
    let pending = issueCache.get(ref)
    if (!pending) {
      pending = (async () => {
        const result = await issues.retrieve(organizationId, ref)
        if (!result.data) return null
        const readable = await readableTeamIds()
        const teamId = result.data.teamId
        return teamId && readable.includes(teamId) ? result.data : null
      })()
      issueCache.set(ref, pending)
    }
    return pending
  }

  return {
    ...identity,
    organizationId,
    tenantId,
    teams: loadTeams,
    projects: loadProjects,
    cycles: loadCycles,
    labels: loadLabels,
    states: loadStates,
    readableTeamIds,
    loadIssue,
    requireScope(scope: 'projects:read' | 'projects:write') {
      if (!identity.scopes.includes(scope))
        throw forbidden(`The credential lacks the ${scope} scope.`)
    },
  }
}

export type CompatContext = ReturnType<typeof createContext>
