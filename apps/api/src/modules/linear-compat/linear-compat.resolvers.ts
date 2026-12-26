import type { GraphQLResolveInfo } from 'graphql'

import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import * as projects from '../projects/index.js'
import * as workStructure from '../work-structure/index.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { CompatContext, IssueNode } from './linear-compat.context.js'
import {
  badInput,
  fromProjectsError,
  pathOf,
  unsupported,
} from './linear-compat.errors.js'
import {
  translateIssueFilter,
  type LinearIssueFilter,
} from './linear-compat.filters.js'
import { encodeFilterParam } from '@876/projects/views'
import {
  priorityToName,
  priorityToNumber,
  requiredDateTime,
  stateTypeFromCategory,
  toDateTime,
} from './linear-compat.mapping.js'
import {
  buildConnection,
  decodeCursor,
  pageInMemory,
  resolveWindow,
  type ConnectionArgs,
  type PageWindow,
} from './linear-compat.pagination.js'

type Args<T = Record<string, unknown>> = ConnectionArgs & T
type Fn<TSource = unknown, TArgs = Args> = (
  source: TSource,
  args: TArgs,
  context: CompatContext,
  info: GraphQLResolveInfo
) => unknown

const NATIVE_CHUNK = 100

function check<T>(result: { data: T | null; error: ProjectsError | null }): T {
  if (result.data === null)
    throw fromProjectsError(result.error ?? getError('projects/internal-error'))
  return result.data
}

type UserSource = { id: string; resolved: boolean; name?: string | null; email?: string | null }

const stamps = (row: { createdAt: number; updatedAt: number }) => row

function rejectUnsupportedInput(
  input: Record<string, unknown>,
  keys: readonly string[],
  info: GraphQLResolveInfo
) {
  for (const key of keys)
    if (input[key] !== undefined)
      throw unsupported(`input field "${key}".`, [...pathOf(info), 'input', key])
}

async function stateKey(
  context: CompatContext,
  teamId: string,
  stateId: string
): Promise<string> {
  const states = await workStructure.listEffectiveWorkflowStates(context.tenantId, teamId)
  const state = states.find((row) => row.id === stateId && row.archivedAt == null)
  if (!state) throw badInput(`Unknown stateId "${stateId}" for this team.`)
  return state.key
}

function orderKey(args: ConnectionArgs): 'created' | 'updated' {
  return args.orderBy === 'updatedAt' ? 'updated' : 'created'
}

type NativePage<T> = { items: T[]; hasMore: boolean }

/** Collects up to `window.limit` rows through the native cursor API in chunks of 100. */
async function collectNative<T extends { id: string }>(
  window: PageWindow,
  path: ReadonlyArray<string | number>,
  fetchPage: (
    take: number,
    cursor: string | undefined,
    direction: 'forward' | 'backward'
  ) => Promise<NativePage<T>>
) {
  if (window.direction === 'backward' && !window.cursor)
    throw unsupported('last requires before on this connection.', path)
  let cursor = window.cursor ? decodeCursor(window.cursor) : undefined
  let collected: T[] = []
  let more = false
  while (collected.length < window.limit) {
    const take = Math.min(NATIVE_CHUNK, window.limit - collected.length)
    const page = await fetchPage(take, cursor, window.direction)
    more = page.hasMore
    collected =
      window.direction === 'forward'
        ? [...collected, ...page.items]
        : [...page.items, ...collected]
    if (!page.hasMore || page.items.length === 0) break
    cursor =
      window.direction === 'forward'
        ? page.items[page.items.length - 1]!.id
        : page.items[0]!.id
  }
  if (collected.length === 0) more = false
  return window.direction === 'forward'
    ? buildConnection(collected, (row) => row.id, {
        hasNextPage: more,
        hasPreviousPage: window.cursor !== null,
      })
    : buildConnection(collected, (row) => row.id, {
        hasNextPage: window.cursor !== null,
        hasPreviousPage: more,
      })
}

const emptyConnection = () =>
  buildConnection<never>([], () => '', {
    hasNextPage: false,
    hasPreviousPage: false,
  })

async function resolveIssueIds(
  context: CompatContext,
  values: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  await Promise.all(
    values.map(async (value) => {
      if (value.startsWith('iss_')) return void out.set(value, value)
      const issue = await context.loadIssue(value)
      if (issue) out.set(value, issue.id)
    })
  )
  return out
}

function collectIdValues(filter: LinearIssueFilter | null | undefined) {
  const id = filter?.id
  if (!id) return []
  return [id.eq, id.neq, ...(id.in ?? []), ...(id.nin ?? [])].filter(
    (value): value is string => typeof value === 'string'
  )
}

const viewerIdentity = (context: CompatContext): UserSource => ({
  id: context.clientId,
  resolved: true,
  name: context.clientName,
  email: null,
})

const Query: Record<string, Fn> = {
  viewer: (_s, _a, context) => {
    context.requireScope('projects:read')
    return viewerIdentity(context)
  },
  teams: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    return pageInMemory(await context.teams(), args, pathOf(info), stamps)
  },
  team: async (_s, args, context) => {
    context.requireScope('projects:read')
    const id = String((args as { id: string }).id)
    const team = (await context.teams()).find((row) => row.id === id)
    if (!team) throw fromProjectsError(getError('projects/team-not-found'))
    return team
  },
  users: (_s, _a, context, info) => {
    context.requireScope('projects:read')
    throw unsupported(
      'users: the Core directory is not disclosed to integration credentials.',
      pathOf(info)
    )
  },
  user: (_s, _a, context, info) => {
    context.requireScope('projects:read')
    throw unsupported(
      'user: the Core directory is not disclosed to integration credentials.',
      pathOf(info)
    )
  },
  issues: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    const path = pathOf(info)
    const window = resolveWindow(args, path)
    const filter = (args as { filter?: LinearIssueFilter | null }).filter
    const idMap = await resolveIssueIds(context, collectIdValues(filter))
    const translated = translateIssueFilter(filter, path, (values) =>
      values.flatMap((value) => idMap.get(value) ?? [])
    )
    if (translated.matchesNothing) return emptyConnection()
    const readable = await context.readableTeamIds()
    if (readable.length === 0) return emptyConnection()
    const order = orderKey(args)
    return collectNative(window, path, async (take, cursor, direction) => {
      const result = await issues.list(
        context.organizationId,
        {
          // A filtered list runs as a view, which names its sort instead.
          ...(translated.filter
            ? {
                view: 'system:all',
                filter: encodeFilterParam(translated.filter),
                sort: order === 'updated' ? '-updatedAt' : '-createdAt',
              }
            : { order }),
          limit: take,
          ...(cursor
            ? direction === 'forward'
              ? { starting_after: cursor }
              : { ending_before: cursor }
            : {}),
        },
        readable,
        {
          ...(translated.includeIds ? { issueIds: translated.includeIds } : {}),
          ...(translated.excludeIds.length
            ? { excludeIssueIds: translated.excludeIds }
            : {}),
        }
      )
      const data = check(result)
      return { items: data.items, hasMore: data.hasMore }
    })
  },
  issue: async (_s, args, context) => {
    context.requireScope('projects:read')
    const issue = await context.loadIssue(String((args as { id: string }).id))
    if (!issue) throw fromProjectsError(getError('projects/issue-not-found'))
    return issue
  },
  projects: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    return pageInMemory(await context.projects(), args, pathOf(info), stamps)
  },
  project: async (_s, args, context) => {
    context.requireScope('projects:read')
    const result = await projects.retrieve(
      context.organizationId,
      String((args as { id: string }).id)
    )
    return check(result)
  },
  cycles: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    return pageInMemory(await context.cycles(), args, pathOf(info), stamps)
  },
  workflowStates: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    return pageInMemory(await context.states(), args, pathOf(info), stamps)
  },
  issueLabels: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    return pageInMemory(await context.labels(), args, pathOf(info), stamps)
  },
  comments: async (_s, args, context, info) => {
    context.requireScope('projects:read')
    const path = pathOf(info)
    const filter = (
      args as { filter?: { issue?: { id?: { eq?: string | null } } } | null }
    ).filter
    const ref = filter?.issue?.id?.eq
    if (!ref)
      throw unsupported(
        'comments requires filter.issue.id.eq.',
        [...path, 'filter']
      )
    const issue = await context.loadIssue(ref)
    if (!issue) throw fromProjectsError(getError('projects/issue-not-found'))
    const all: NonNullable<
      Awaited<ReturnType<typeof comments.list>>['data']
    >['items'] = []
    let cursor: string | undefined
    while (all.length < 2000) {
      const page = check(
        await comments.list(context.organizationId, issue.id, {
          limit: 100,
          ...(cursor ? { starting_after: cursor } : {}),
        })
      )
      all.push(...page.items)
      const last = page.items[page.items.length - 1]
      if (!page.hasMore || !last) break
      cursor = last.id
    }
    return pageInMemory(all, args, path, stamps)
  },
}

function actor(context: CompatContext) {
  return { type: 'system' as const, id: context.clientId }
}

const ISSUE_CREATE_UNSUPPORTED = [
  'parentId',
  'estimate',
  'dueDate',
  'subscriberIds',
  'templateId',
  'createAsUser',
  'sortOrder',
] as const
const ISSUE_UPDATE_UNSUPPORTED = [
  'teamId',
  'parentId',
  'estimate',
  'dueDate',
  'subscriberIds',
  'sortOrder',
] as const

const Mutation: Record<string, Fn> = {
  issueCreate: async (_s, args, context, info) => {
    context.requireScope('projects:write')
    const input = (args as { input: Record<string, unknown> }).input
    rejectUnsupportedInput(input, ISSUE_CREATE_UNSUPPORTED, info)
    const teamId = String(input.teamId)
    const visible = await context.readableTeamIds()
    if (!visible.includes(teamId))
      throw fromProjectsError(getError('projects/team-not-found'))
    const body: Record<string, unknown> = {
      teamId,
      title: input.title,
      actor: actor(context),
    }
    if (input.description !== undefined) body.description = input.description
    if (input.priority !== undefined && input.priority !== null)
      body.priority = priorityToName(input.priority as number)
    if (typeof input.stateId === 'string')
      body.status = await stateKey(context, teamId, input.stateId)
    if (input.assigneeId !== undefined) body.assigneeUserId = input.assigneeId
    if (input.projectId !== undefined) body.projectId = input.projectId
    if (input.cycleId !== undefined) body.cycleId = input.cycleId
    if (input.labelIds !== undefined) body.labelIds = input.labelIds
    const parsed = issues.createIssueBodySchema.safeParse(body)
    if (!parsed.success) throw badInput(parsed.error.issues[0]?.message ?? 'Invalid input.')
    const created = check(
      await issues.create(context.organizationId, parsed.data, {
        createSource: 'integration',
      })
    )
    const fresh = check(await issues.retrieve(context.organizationId, created.id))
    return { success: true, issue: fresh }
  },
  issueUpdate: async (_s, args, context, info) => {
    context.requireScope('projects:write')
    const { id, input } = args as { id: string; input: Record<string, unknown> }
    rejectUnsupportedInput(input, ISSUE_UPDATE_UNSUPPORTED, info)
    const current = await context.loadIssue(id)
    if (!current) throw fromProjectsError(getError('projects/issue-not-found'))
    const body: Record<string, unknown> = { actor: actor(context) }
    if (input.title !== undefined) {
      if (input.title === null) throw badInput('title cannot be null.')
      body.title = input.title
    }
    if (input.description !== undefined) body.description = input.description
    if (input.priority !== undefined) {
      if (input.priority === null) throw badInput('priority cannot be null.')
      body.priority = priorityToName(input.priority as number)
    }
    if (input.stateId !== undefined) {
      if (typeof input.stateId !== 'string')
        throw badInput('stateId cannot be null.')
      body.status = await stateKey(context, current.teamId ?? '', input.stateId)
    }
    if (input.assigneeId !== undefined) body.assigneeUserId = input.assigneeId
    if (input.projectId !== undefined) body.projectId = input.projectId
    if (input.cycleId !== undefined) body.cycleId = input.cycleId
    if (input.labelIds !== undefined) body.labelIds = input.labelIds
    const parsed = issues.updateIssueBodySchema.safeParse(body)
    if (!parsed.success) throw badInput(parsed.error.issues[0]?.message ?? 'Invalid input.')
    const updated = check(
      await issues.update(context.organizationId, current.id, parsed.data)
    )
    const fresh = check(await issues.retrieve(context.organizationId, updated.id))
    return { success: true, issue: fresh }
  },
  commentCreate: async (_s, args, context, info) => {
    context.requireScope('projects:write')
    const input = (args as { input: Record<string, unknown> }).input
    rejectUnsupportedInput(input, ['parentId', 'createAsUser'], info)
    const issue = await context.loadIssue(String(input.issueId))
    if (!issue) throw fromProjectsError(getError('projects/issue-not-found'))
    const comment = check(
      await comments.create(
        context.organizationId,
        issue.id,
        { body: String(input.body) },
        actor(context)
      )
    )
    return { success: true, comment }
  },
}

type StateSource = { id: string; name: string; category: string; color: string; position: number; createdAt: number; updatedAt: number }
type CommentSource = { id: string; issueId: string; authorUserId: string | null; body: string; createdAt: number; updatedAt: number }
type TeamSource = { id: string; key: string; name: string; description: string | null; createdAt: number; updatedAt: number }

const dates = {
  createdAt: ((s: { createdAt: number }) => requiredDateTime(s.createdAt)) as Fn<{ createdAt: number }>,
  updatedAt: ((s: { updatedAt: number }) => requiredDateTime(s.updatedAt)) as Fn<{ updatedAt: number }>,
}

const stateFields = {
  type: ((s: StateSource) => stateTypeFromCategory(s.category)) as Fn<StateSource>,
}

function userFor(id: string | null): UserSource | null {
  return id ? { id, resolved: false } : null
}

export const RESOLVERS: Record<string, Record<string, Fn>> = {
  Query,
  Mutation,
  User: {
    name: (s: UserSource, _a, _c, info) => {
      if (s.resolved) return s.name ?? null
      throw unsupported('User.name is not disclosed by this API.', pathOf(info))
    },
    email: (s: UserSource, _a, _c, info) => {
      if (s.resolved) return s.email ?? null
      throw unsupported('User.email is not disclosed by this API.', pathOf(info))
    },
  } as Record<string, Fn>,
  Team: { ...dates, description: ((s: TeamSource) => s.description) as Fn } as Record<string, Fn>,
  Project: { ...dates } as Record<string, Fn>,
  Cycle: {
    ...dates,
    name: ((s: { name: string }) => s.name) as Fn,
    completedAt: ((s: { completedAt: number | null }) => toDateTime(s.completedAt)) as Fn,
    startsAt: ((s: { startsAt: number }) => requiredDateTime(s.startsAt)) as Fn,
    endsAt: ((s: { endsAt: number }) => requiredDateTime(s.endsAt)) as Fn,
  } as Record<string, Fn>,
  WorkflowState: { ...dates, ...stateFields } as Record<string, Fn>,
  IssueLabel: { ...dates } as Record<string, Fn>,
  Comment: {
    ...dates,
    user: ((s: CommentSource) => userFor(s.authorUserId)) as Fn,
    issue: (async (s: CommentSource, _a: unknown, context: CompatContext) =>
      context.loadIssue(s.issueId)) as Fn,
  } as Record<string, Fn>,
  Issue: {
    ...dates,
    priority: ((s: IssueNode) => priorityToNumber(s.priority)) as Fn,
    state: ((s: IssueNode) => s.state) as Fn,
    team: (async (s: IssueNode, _a: unknown, context: CompatContext) =>
      (await context.teams()).find((team) => team.id === s.teamId) ?? null) as Fn,
    assignee: ((s: IssueNode) => userFor(s.assigneeUserId)) as Fn,
    project: (async (s: IssueNode, _a: unknown, context: CompatContext) =>
      s.projectId
        ? ((await context.projects()).find((p) => p.id === s.projectId) ?? null)
        : null) as Fn,
    cycle: (async (s: IssueNode, _a: unknown, context: CompatContext) =>
      s.cycleId
        ? ((await context.cycles()).find((c) => c.id === s.cycleId) ?? null)
        : null) as Fn,
    labels: ((s: IssueNode, args: Args, _c: CompatContext, info: GraphQLResolveInfo) =>
      pageInMemory(s.labels, args, pathOf(info), stamps)) as Fn,
  } as Record<string, Fn>,
}
