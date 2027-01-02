/**
 * The live records, one level at a time: which sessions a viewer gets, in what
 * order and pages, and what of each they may see (D03, D04, D06).
 */
import {
  LIVE_AGENT_EXPAND,
  LIVE_CURSOR_MAX_AGE_SECONDS,
  LIVE_LIMITS,
  LIVE_ORCHESTRATOR_EXPAND,
  LIVE_TEXT,
  liveText,
  parseLiveExpand,
  type AgentSession,
  type LiveAgentCounts,
  type LiveAgentPreview,
  type LiveAgent,
  type LiveCursorList,
  type LiveDeleted,
  type LiveList,
  type LiveOrchestrator,
  type LiveState,
  type LiveTodo,
} from '@876/projects/contracts'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { isHandoffSession } from '../delivery/handoff-runtime.js'
import {
  nameOwners,
  ownerOf,
  type OwnershipFacts,
} from './agent-session.owner.js'
import * as sessionRepository from './agent-session.repository.js'
import {
  ENDED_SESSION_WINDOW_SECONDS,
  execute,
  fail,
  outlineTree,
  sessionsInScope,
} from './agent-session.service.js'
import * as treeRepository from './agent-session.tree-repository.js'
import {
  agentOrder,
  agentRecord,
  expandRecord,
  liveCounts,
  liveCursor,
  liveHealth,
  liveState,
  liveTodo,
  newestFirst,
  orchestratorRecord,
  readLiveCursor,
  type Expansions,
  type Ordered,
  type RecordSource,
} from './live-record.mapper.js'
import * as repository from './live-record.repository.js'
import type {
  ListAgentsInput,
  ListChangesInput,
  ListOrchestratorsInput,
  ListTodosInput,
  RetrieveRecordInput,
} from './live-record.schemas.js'

/** Who reads the live records, and what that decides. */
export type Viewer = {
  userId: string | null
  admin: boolean
  /** Unset when the viewer reads every Project. */
  readable?: ReadonlySet<string>
}

/** One session, or queued launch, where the viewer's tree has it. */
type Node = Ordered & {
  /** The direct parent, also when the viewer cannot read it. */
  parentId: string | null
  projectId: string
  harness: string | null
  launch: repository.QueuedLaunch | null
  /**
   * The state and health at a moment in milliseconds, which time alone can
   * change; null when it neither runs now nor may have run before.
   */
  livenessAt: ((moment: number) => string) | null
  children: Node[]
}

const descendants = (node: Node): Node[] =>
  node.children.flatMap((child) => [child, ...descendants(child)])
const withDescendants = (nodes: readonly Node[]): Node[] =>
  nodes.flatMap((node) => [node, ...descendants(node)])
const flatten = (sessions: readonly AgentSession[]): AgentSession[] =>
  sessions.flatMap((session) => [session, ...flatten(session.children ?? [])])
const isOpen = (node: Node) =>
  node.state === 'running' || node.state === 'queued'

/**
 * The tree a viewer reads: the sessions of the outlines without cloud agents,
 * the queued launches under their parents, and no hidden Project.
 */
function viewerTree(
  outlines: readonly treeRepository.SessionOutline[],
  launches: readonly repository.QueuedLaunch[],
  readable: ReadonlySet<string> | undefined,
  at: number
): Node[] {
  const kept = outlines.filter(({ row }) => !isHandoffSession(row))
  const tree = outlineTree(kept, at)
  const placed = new Map(flatten(tree).map((session) => [session.id, session]))
  for (const launch of launches) {
    const parent = placed.get(launch.parentId)
    if (launch.executionStatus !== null || !parent || placed.has(launch.id))
      continue
    // All that placing and scoping read of a session.
    const queued = {
      id: launch.id,
      parentId: parent.id,
      projectId: launch.projectId,
      children: [],
    } as unknown as AgentSession
    ;(parent.children ??= []).push(queued)
    placed.set(queued.id, queued)
  }
  const rows = new Map(kept.map((outline) => [outline.row.id, outline]))
  const open = new Map(launches.map((launch) => [launch.id, launch]))
  const node = (session: AgentSession): Node => {
    const outline = rows.get(session.id)
    const row = outline?.row
    const launch = open.get(session.id) ?? null
    const stateAt = (moment: number) =>
      row
        ? liveState(
            {
              sessionOutcome: row.sessionOutcome,
              status: row.status,
              finishedAt: row.finishedAt,
              runStatus: row.run.status,
              runtimeStatus: row.runtimeBinding?.runtimeStatus ?? null,
              heartbeatAt: row.runtimeBinding?.heartbeatAt,
              runtimeUpdatedAt: row.runtimeBinding?.runtimeUpdatedAt,
            },
            moment
          )
        : 'queued'
    const state = stateAt(at)
    return {
      id: session.id,
      parentId: session.parentId,
      projectId: session.projectId,
      state,
      startedAt:
        state === 'queued' || row?.startedAt == null
          ? null
          : Number(row.startedAt),
      createdAt: row ? Number(row.createdAt) : launch!.createdAt,
      harness:
        row?.runtimeBinding?.harness ?? (row ? row.harnessKey : null) ?? null,
      // Once the session has begun, it is the Execution alone.
      launch: !row || row.status === 'queued' ? launch : null,
      // A session of a closed Run stops running when its heartbeat gets old.
      livenessAt: outline
        ? (moment) => {
            const then = stateAt(moment)
            return then === 'running'
              ? `${then} ${liveHealth(outline.row, outline.lastMcpActivityAt, moment)}`
              : then
          }
        : null,
      children: (session.children ?? []).map(node),
    }
  }
  return (readable ? sessionsInScope(tree, readable) : tree).map(node)
}

type Place = { node: Node; root: Node }

/**
 * One session or queued launch with its root in the viewer's tree, which holds
 * every agent under that root however long ago it ended. Null when the id is
 * not in the viewer's tree.
 */
async function placeOf(
  tx: Prisma.TransactionClient,
  tenantId: string,
  id: string,
  readable: ReadonlySet<string> | undefined,
  at = Date.now(),
  launches?: readonly repository.QueuedLaunch[]
): Promise<Place | null> {
  const open = launches ?? (await repository.queuedLaunches(tx, tenantId))
  const waiting = open.find(
    (launch) => launch.id === id && launch.executionStatus === null
  )
  const { outlines } = await treeRepository.lineageOutlines(
    tx,
    tenantId,
    waiting?.parentId ?? id
  )
  for (const root of viewerTree(outlines, open, readable, at)) {
    const node = withDescendants([root]).find((found) => found.id === id)
    if (node) return { node, root }
  }
  return null
}

/** What each session's owner and account are read from. */
type Ownership = {
  facts: Map<string, OwnershipFacts>
  owners: Map<string, string | null>
}
const newOwnership = (): Ownership => ({ facts: new Map(), owners: new Map() })

/** Reads the facts of the trees in one call and resolves owners from the top. */
async function readOwners(
  tx: Prisma.TransactionClient,
  tenantId: string,
  roots: readonly Node[],
  into: Ownership
): Promise<void> {
  const missing = withDescendants(roots)
    .map((node) => node.id)
    .filter((id) => !into.facts.has(id))
  if (missing.length)
    for (const found of await sessionRepository.listOwnershipFacts(
      tenantId,
      missing,
      tx
    ))
      into.facts.set(found.id, found)
  const resolve = (node: Node, parentOwner: string | null) => {
    const found = into.facts.get(node.id)
    const owner = found ? ownerOf(found, parentOwner) : parentOwner
    into.owners.set(node.id, owner)
    for (const child of node.children) resolve(child, owner)
  }
  for (const root of roots) resolve(root, null)
}

const accountOf = (facts: OwnershipFacts | undefined) =>
  facts?.runtimeBinding?.account ??
  facts?.issueClaims.find((claim) => claim.accountLabel)?.accountLabel ??
  null

/** Whether the viewer may see the machine and account of an owner's session. */
const seesDetail = (viewer: Viewer, owner: string | null) =>
  viewer.admin || viewer.userId === null || owner === viewer.userId

/** A record to build: `node` is an orchestrator when it is its own root. */
type Subject = Place & {
  counts: LiveAgentCounts
  /** Set on an orchestrator. */
  preview?: LiveAgentPreview[]
}

const countsOf = (node: Node) =>
  liveCounts(descendants(node).map((child) => child.state))

const subjectOf = (node: Node, root: Node): Subject => ({
  node,
  root,
  counts: countsOf(node),
})

/** An orchestrator read with its whole tree, with the logos of its agents. */
async function orchestratorSubject(
  tx: Prisma.TransactionClient,
  tenantId: string,
  root: Node,
  readable: ReadonlySet<string> | undefined
): Promise<Subject> {
  const summaries = await repository.agentSummaries(
    tx,
    tenantId,
    [root.id],
    readable
  )
  return { ...subjectOf(root, root), preview: summaries.get(root.id)!.preview }
}

/** The records of a page, and those of the agent lists they expand. */
type Loaded = {
  records: (LiveOrchestrator | LiveAgent)[]
  /** By orchestrator id. */
  agents: Map<string, { records: LiveAgent[]; hasMore: boolean }>
  found: Omit<Expansions, 'users'>
  /** The people named by a claim, or not yet named. */
  people: { userId: string; userName: string | null }[]
}

type Context = {
  organizationId: string
  viewer: Viewer
  at: number
  paths: ReadonlySet<string>
  ownership: Ownership
}

/** The paths of an expanded agent, out of those of its orchestrator. */
const nested = (paths: ReadonlySet<string>): ReadonlySet<string> =>
  new Set(LIVE_AGENT_EXPAND.filter((path) => paths.has(`agents.data.${path}`)))

const agentsUrl = (organizationId: string, orchestratorId: string) =>
  `/v1/organizations/${organizationId}/delivery/live/orchestrators/${orchestratorId}/agents`
const todosUrl = (organizationId: string, agentId: string) =>
  `/v1/organizations/${organizationId}/delivery/live/agents/${agentId}/todos`

/**
 * Reads what the records of a page show. Each kind of related record is read
 * once for the whole page, so the statements do not grow with the agents.
 */
async function load(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: Context,
  page: readonly Subject[],
  /** The expanded agents of the page's orchestrators, by orchestrator id. */
  lists: ReadonlyMap<
    string,
    { subjects: Subject[]; hasMore: boolean }
  > = new Map()
): Promise<Loaded> {
  const { organizationId, viewer, at, paths, ownership } = context
  const agentPaths = nested(paths)
  const listed = [...lists.values()].flatMap((list) => list.subjects)
  const rows = await repository.recordRows(
    tx,
    tenantId,
    [...page, ...listed].map((subject) => subject.node.id),
    page
      .filter(({ node, root }) => node === root)
      .map(({ node }) => ({
        rootId: node.id,
        agents: descendants(node)
          .filter(isOpen)
          .sort(agentOrder)
          .map((agent) => ({
            id: agent.id,
            launchIssueId: agent.launch?.issueId ?? null,
          })),
      }))
  )
  const record = ({ node, root, counts, preview }: Subject) => {
    const owner = ownership.owners.get(node.id) ?? null
    const source: RecordSource = {
      id: node.id,
      session: rows.sessions.get(node.id) ?? null,
      launch: node.launch,
      state: node.state,
      projectId: node.projectId,
      owner,
      account: accountOf(ownership.facts.get(node.id)),
      detail: seesDetail(viewer, owner),
      counts,
      preview,
      issues: rows.issues,
      cardIssues: rows.cardIssues.get(node.id),
      readable: viewer.readable,
      now: at,
    }
    return node === root
      ? orchestratorRecord(source)
      : agentRecord(source, {
          parent: node.parentId ?? root.id,
          orchestrator: root.id,
        })
  }
  const records = page.map(record)
  const agents = new Map(
    [...lists].map(([id, list]) => [
      id,
      {
        records: list.subjects.map(record) as LiveAgent[],
        hasMore: list.hasMore,
      },
    ])
  )

  const wanted = {
    project: new Set<string>(),
    goal: new Set<string>(),
    brief: new Set<string>(),
    report: new Set<string>(),
    todos: new Set<string>(),
  }
  const people = new Set<string>()
  const collect = (
    of: LiveOrchestrator | LiveAgent,
    expanded: ReadonlySet<string>
  ) => {
    if (expanded.has('project')) wanted.project.add(of.project as string)
    if (expanded.has('todos')) wanted.todos.add(of.id)
    if (expanded.has('user') && of.user) people.add(of.user as string)
    if (of.object === 'live.orchestrator') {
      if (expanded.has('goal') && of.goal) wanted.goal.add(of.goal as string)
      return
    }
    if (expanded.has('brief') && of.brief) wanted.brief.add(of.brief as string)
    if (expanded.has('report') && of.report)
      wanted.report.add(of.report as string)
  }
  for (const of of records) collect(of, paths)
  for (const list of agents.values())
    for (const of of list.records) collect(of, agentPaths)

  const related = Object.values(wanted).some((ids) => ids.size)
    ? await repository.relatedRows(tx, tenantId, {
        projectIds: [...wanted.project],
        goalIds: [...wanted.goal],
        briefIds: [...wanted.brief],
        reportIds: [...wanted.report],
        todoAgentIds: [...wanted.todos],
        // One more than shown, to tell whether there are more.
        todosEach: LIVE_LIMITS.expanded + 1,
      })
    : { projects: [], goals: [], briefs: [], reports: [], todos: [] }
  const readable = (projectId: string | null) =>
    !viewer.readable || (projectId !== null && viewer.readable.has(projectId))
  const todos = new Map<string, LiveList<LiveTodo>>(
    [...wanted.todos].map((id) => {
      const own = related.todos.filter((todo) => todo.agentId === id)
      return [
        id,
        {
          object: 'list',
          url: todosUrl(organizationId, id),
          has_more: own.length > LIVE_LIMITS.expanded,
          data: own.slice(0, LIVE_LIMITS.expanded).map(liveTodo),
        },
      ]
    })
  )
  const claimName = (userId: string) => {
    for (const facts of ownership.facts.values()) {
      const claim = facts.issueClaims.find(
        (item) => item.ownerName && item.ownerUserId === userId
      )
      if (claim) return claim.ownerName
    }
    return null
  }
  return {
    records,
    agents,
    found: {
      projects: new Map(
        related.projects
          .filter(({ id }) => readable(id))
          .map((row) => [row.id, { object: 'project', ...row }])
      ),
      goals: new Map(
        related.goals
          .filter(({ projectId }) => readable(projectId))
          .map(({ projectId: _projectId, ...row }) => [
            row.id,
            { object: 'goal', ...row },
          ])
      ),
      issues: new Map(
        [...rows.issues.values()]
          .filter(({ projectId }) => readable(projectId))
          .map((issue) => [
            issue.id,
            {
              object: 'issue',
              id: issue.id,
              key: issue.identifier,
              title: issue.title,
              status: issue.status,
            },
          ])
      ),
      briefs: new Map(
        related.briefs.map((row) => [row.id, { object: 'brief', ...row }])
      ),
      reports: new Map(
        related.reports.map(({ submittedAt, summary, ...row }) => [
          row.id,
          {
            object: 'execution_report',
            ...row,
            summary: liveText(summary, LIVE_TEXT.reportSummary),
            submitted_at: submittedAt,
          },
        ])
      ),
      todos,
    },
    people: [...people].map((userId) => ({
      userId,
      userName: claimName(userId),
    })),
  }
}

/** Names the people, then puts the expanded records into the page. */
async function expanded(
  context: Pick<Context, 'organizationId' | 'paths'>,
  loaded: Loaded
): Promise<(LiveOrchestrator | LiveAgent)[]> {
  const { organizationId, paths } = context
  await nameOwners(organizationId, loaded.people)
  const found: Expansions = {
    ...loaded.found,
    users: new Map(
      loaded.people.map(({ userId, userName }) => [
        userId,
        { object: 'user', id: userId, name: userName },
      ])
    ),
  }
  const agentPaths = nested(paths)
  for (const record of loaded.records) {
    expandRecord(record, paths, found)
    const list = loaded.agents.get(record.id)
    if (!list || record.object !== 'live.orchestrator') continue
    for (const agent of list.records) expandRecord(agent, agentPaths, found)
    record.agents = {
      object: 'list',
      url: agentsUrl(organizationId, record.id),
      has_more: list.hasMore,
      data: list.records,
    }
  }
  return loaded.records
}

const refused = (param: string, message: string) => ({
  data: null,
  error: getError('projects/invalid-request', { param, message }),
})

function expandPaths(
  input: readonly string[] | undefined,
  allowed: readonly string[],
  list: boolean
): ServiceResult<ReadonlySet<string>> {
  const parsed = parseLiveExpand(input ?? [], allowed, list)
  return parsed.invalid === null
    ? { data: parsed.paths, error: null }
    : refused(
        'expand',
        `Invalid expand: "${parsed.invalid}" cannot be expanded.`
      )
}

/** The page size, which is smaller when each record holds a list. */
function pageLimit(
  asked: number | undefined,
  limits: { default: number; max: number },
  paths: ReadonlySet<string>
): ServiceResult<number> {
  if (!paths.has('agents') && !paths.has('todos'))
    return { data: asked ?? limits.default, error: null }
  const max = LIVE_LIMITS.expanded
  return asked !== undefined && asked > max
    ? refused(
        'limit',
        `Invalid limit: at most ${max} when agents or todos are expanded.`
      )
    : { data: asked ?? max, error: null }
}

/** The index after `starting_after`, which must be in the list. */
function pageStart(
  items: readonly { id: string }[],
  startingAfter: string | undefined
): number {
  if (startingAfter === undefined) return 0
  const index = items.findIndex((item) => item.id === startingAfter)
  if (index < 0)
    fail('projects/invalid-request', {
      param: 'starting_after',
      message: 'Invalid starting_after: no record of this list has that id.',
    })
  return index + 1
}

/**
 * The agents after `starting_after`. One that has left the asked states since
 * its page is taken where it was, among the first of them, so that the page
 * after it does not come back empty.
 */
function agentsAfter(
  all: readonly Node[],
  startingAfter: string | undefined,
  states: readonly LiveState[] | undefined
): readonly Node[] {
  const start = pageStart(all, startingAfter)
  const last = startingAfter === undefined ? undefined : all[start - 1]
  if (!last || !states || states.includes(last.state)) return all.slice(start)
  const [first] = [...states].sort((a, b) =>
    agentOrder({ ...last, state: a }, { ...last, state: b })
  )
  const place = { ...last, state: first! }
  return all.filter((agent) => agentOrder(place, agent) < 0)
}

/** The tree of level 1, with every root, listed or not. */
async function levelOneTree(
  tx: Prisma.TransactionClient,
  tenantId: string,
  readable: ReadonlySet<string> | undefined,
  at: number
): Promise<{ roots: Node[]; launches: repository.QueuedLaunch[] }> {
  const outlines = await treeRepository.listOutlines(tx, tenantId, {
    endedSince: BigInt(Math.floor(at / 1000)) - ENDED_SESSION_WINDOW_SECONDS,
    projectIds: readable ? [...readable] : undefined,
  })
  const launches = await repository.queuedLaunches(tx, tenantId)
  return { roots: viewerTree(outlines, launches, readable, at), launches }
}

/** Whether level 1 has a reason to list a root. */
const isWorking = (root: Node) => withDescendants([root]).some(isOpen)

/**
 * The filters of level 1 on the given roots: `matching` pass `scope`, `project`
 * and `harness`; `listed` are those of them that are working and pass
 * `machine`.
 */
async function chooseOrchestrators(
  tx: Prisma.TransactionClient,
  tenantId: string,
  viewer: Viewer,
  query: Pick<
    ListOrchestratorsInput,
    'scope' | 'project' | 'machine' | 'harness'
  >,
  ownership: Ownership,
  roots: readonly Node[]
): Promise<{ matching: Node[]; listed: Node[] }> {
  await readOwners(tx, tenantId, roots, ownership)
  const owner = (node: Node) => ownership.owners.get(node.id) ?? null
  const matching = roots.filter(
    (root) =>
      (query.scope === 'team' ||
        viewer.userId === null ||
        owner(root) === viewer.userId) &&
      (!query.project || root.projectId === query.project) &&
      (!query.harness || root.harness === query.harness)
  )
  let listed = matching.filter(isWorking)
  if (query.machine) {
    // A machine the viewer may not see is never found by filtering on it.
    const candidates = new Map(
      listed.map((root) => [
        root.id,
        [root, ...descendants(root).filter(isOpen)].filter((node) =>
          seesDetail(viewer, owner(node))
        ),
      ])
    )
    const machines = await repository.machineIds(
      tx,
      tenantId,
      [...candidates.values()].flat().map((node) => node.id)
    )
    listed = listed.filter((root) =>
      candidates
        .get(root.id)!
        .some(
          (node) =>
            (machines.get(node.id) ?? node.launch?.machineId) === query.machine
        )
    )
  }
  return { matching, listed }
}

export async function listOrchestrators(
  organizationId: string,
  viewer: Viewer,
  query: ListOrchestratorsInput
): Promise<ServiceResult<LiveCursorList<LiveOrchestrator>>> {
  const paths = expandPaths(query['expand[]'], LIVE_ORCHESTRATOR_EXPAND, true)
  if (paths.error !== null) return paths
  const limit = pageLimit(query.limit, LIVE_LIMITS.orchestrators, paths.data)
  if (limit.error !== null) return limit
  // Taken before the first read, so that no later change is missed.
  const at = Date.now()
  const context: Context = {
    organizationId,
    viewer,
    at,
    paths: paths.data,
    ownership: newOwnership(),
  }
  const { readable } = viewer
  const read = await execute(organizationId, async (tx, tenantId) => {
    const { roots: tree, launches } = await levelOneTree(
      tx,
      tenantId,
      readable,
      at
    )
    const { ownership } = context
    const { listed: roots } = await chooseOrchestrators(
      tx,
      tenantId,
      viewer,
      query,
      ownership,
      tree.filter(isWorking)
    )
    roots.sort(newestFirst)
    const start = pageStart(roots, query.starting_after)
    const page = roots.slice(start, start + limit.data)
    const summaries = await repository.agentSummaries(
      tx,
      tenantId,
      page.map((root) => root.id),
      readable
    )
    const lists = new Map<string, { subjects: Subject[]; hasMore: boolean }>()
    if (paths.data.has('agents')) {
      const places: Place[] = []
      for (const root of page) {
        const place = await placeOf(
          tx,
          tenantId,
          root.id,
          readable,
          at,
          launches
        )
        if (place) places.push(place)
      }
      await readOwners(
        tx,
        tenantId,
        places.map((place) => place.node),
        ownership
      )
      for (const { node } of places) {
        const agents = descendants(node).sort(agentOrder)
        lists.set(node.id, {
          subjects: agents
            .slice(0, LIVE_LIMITS.expanded)
            .map((agent) => subjectOf(agent, node)),
          hasMore: agents.length > LIVE_LIMITS.expanded,
        })
      }
    }
    const loaded = await load(
      tx,
      tenantId,
      context,
      page.map((root) => ({
        node: root,
        root,
        ...summaries.get(root.id)!,
      })),
      lists
    )
    return { loaded, hasMore: start + page.length < roots.length }
  })
  if (read.error !== null) return read
  return {
    data: {
      object: 'list',
      url: `/v1/organizations/${organizationId}/delivery/live/orchestrators`,
      has_more: read.data.hasMore,
      cursor: liveCursor(Math.floor(at / 1000)),
      data: (await expanded(context, read.data.loaded)) as LiveOrchestrator[],
    },
    error: null,
  }
}

/** One record, an orchestrator or an agent under one. */
async function retrieve<T extends LiveOrchestrator | LiveAgent>(
  organizationId: string,
  id: string,
  viewer: Viewer,
  query: RetrieveRecordInput,
  kind: 'orchestrator' | 'agent'
): Promise<ServiceResult<T>> {
  const paths = expandPaths(
    query['expand[]'],
    kind === 'orchestrator' ? LIVE_ORCHESTRATOR_EXPAND : LIVE_AGENT_EXPAND,
    false
  )
  if (paths.error !== null) return paths
  const at = Date.now()
  const context: Context = {
    organizationId,
    viewer,
    at,
    paths: paths.data,
    ownership: newOwnership(),
  }
  const read = await execute(organizationId, async (tx, tenantId) => {
    const place = await placeOf(tx, tenantId, id, viewer.readable, at)
    if (!place || (place.node === place.root) !== (kind === 'orchestrator'))
      return fail('live/not-found')
    const { node, root } = place
    await readOwners(tx, tenantId, [root], context.ownership)
    const lists = new Map<string, { subjects: Subject[]; hasMore: boolean }>()
    if (paths.data.has('agents')) {
      const agents = descendants(node).sort(agentOrder)
      lists.set(node.id, {
        subjects: agents
          .slice(0, LIVE_LIMITS.expanded)
          .map((agent) => subjectOf(agent, root)),
        hasMore: agents.length > LIVE_LIMITS.expanded,
      })
    }
    const subject =
      kind === 'orchestrator'
        ? await orchestratorSubject(tx, tenantId, node, viewer.readable)
        : subjectOf(node, root)
    return load(tx, tenantId, context, [subject], lists)
  })
  if (read.error !== null) return read
  const [record] = await expanded(context, read.data)
  return { data: record as T, error: null }
}

export const retrieveOrchestrator = (
  organizationId: string,
  id: string,
  viewer: Viewer,
  query: RetrieveRecordInput
) =>
  retrieve<LiveOrchestrator>(organizationId, id, viewer, query, 'orchestrator')

export const retrieveAgent = (
  organizationId: string,
  id: string,
  viewer: Viewer,
  query: RetrieveRecordInput
) => retrieve<LiveAgent>(organizationId, id, viewer, query, 'agent')

/**
 * The agents of one orchestrator: running, queued, failed, finished. The page
 * starts after `starting_after` wherever that agent is now.
 */
export async function listAgents(
  organizationId: string,
  orchestratorId: string,
  viewer: Viewer,
  query: ListAgentsInput
): Promise<ServiceResult<LiveCursorList<LiveAgent>>> {
  const paths = expandPaths(query['expand[]'], LIVE_AGENT_EXPAND, true)
  if (paths.error !== null) return paths
  const limit = pageLimit(query.limit, LIVE_LIMITS.agents, paths.data)
  if (limit.error !== null) return limit
  const at = Date.now()
  const context: Context = {
    organizationId,
    viewer,
    at,
    paths: paths.data,
    ownership: newOwnership(),
  }
  const read = await execute(organizationId, async (tx, tenantId) => {
    const place = await placeOf(
      tx,
      tenantId,
      orchestratorId,
      viewer.readable,
      at
    )
    if (!place || place.node !== place.root) return fail('live/not-found')
    const { root } = place
    await readOwners(tx, tenantId, [root], context.ownership)
    const all = descendants(root).sort(agentOrder)
    const states = query['state[]']
    const matching = agentsAfter(all, query.starting_after, states).filter(
      (agent) =>
        (!states || states.includes(agent.state)) &&
        (!query.parent || agent.parentId === query.parent)
    )
    const loaded = await load(
      tx,
      tenantId,
      context,
      matching.slice(0, limit.data).map((agent) => subjectOf(agent, root))
    )
    return { loaded, hasMore: matching.length > limit.data }
  })
  if (read.error !== null) return read
  return {
    data: {
      object: 'list',
      url: agentsUrl(organizationId, orchestratorId),
      has_more: read.data.hasMore,
      cursor: liveCursor(Math.floor(at / 1000)),
      data: (await expanded(context, read.data.loaded)) as LiveAgent[],
    },
    error: null,
  }
}

export async function listTodos(
  organizationId: string,
  agentId: string,
  viewer: Viewer,
  query: ListTodosInput
): Promise<ServiceResult<LiveList<LiveTodo>>> {
  const limit = query.limit ?? LIVE_LIMITS.todos.default
  return execute(organizationId, async (tx, tenantId) => {
    if (!(await placeOf(tx, tenantId, agentId, viewer.readable)))
      return fail('live/not-found')
    const { todos } = await repository.relatedRows(tx, tenantId, {
      projectIds: [],
      goalIds: [],
      briefIds: [],
      reportIds: [],
      todoAgentIds: [agentId],
    })
    const start = pageStart(todos, query.starting_after)
    return {
      object: 'list' as const,
      url: todosUrl(organizationId, agentId),
      has_more: todos.length > start + limit,
      data: todos.slice(start, start + limit).map(liveTodo),
    }
  })
}

/** How far before a cursor the search goes, for a write that commits late. */
const CURSOR_OVERLAP_SECONDS = 5

/** The time of `since`, in Unix seconds, when the changes since it can be told. */
function cursorTime(since: string, at: number): ServiceResult<number> {
  const time = readLiveCursor(since)
  if (time === null || time * 1000 > at + CURSOR_OVERLAP_SECONDS * 1000)
    return refused('since', 'Invalid since: not a cursor of a live list.')
  return Math.floor(at / 1000) - time > LIVE_CURSOR_MAX_AGE_SECONDS
    ? { data: null, error: getError('live/cursor-expired') }
    : { data: time, error: null }
}

/**
 * Which of the sessions and queued launches changed since the cursor: a stored
 * time, a launch under one that ended without an Execution, or time alone (D05).
 */
async function changesSince(
  tx: Prisma.TransactionClient,
  tenantId: string,
  nodes: readonly Node[],
  context: Pick<Context, 'viewer' | 'at'>,
  since: number
): Promise<{ changed: Set<string>; ended: repository.EndedLaunch[] }> {
  const from = since - CURSOR_OVERLAP_SECONDS
  const ids = nodes.map((node) => node.id)
  const present = new Set(ids)
  const changed = await repository.changedIds(tx, tenantId, ids, BigInt(from))
  const { readable } = context.viewer
  const ended = (
    await repository.endedLaunches(tx, tenantId, ids, BigInt(from))
  ).filter(
    (launch) =>
      !present.has(launch.id) && (!readable || readable.has(launch.projectId))
  )
  for (const launch of ended) changed.add(launch.parentId)
  for (const { id, launch, livenessAt } of nodes)
    if (
      (launch && launch.updatedAt >= from) ||
      (livenessAt && livenessAt(since * 1000) !== livenessAt(context.at))
    )
      changed.add(id)
  return { changed, ended }
}

/** The changes of one level, cut at the limit. */
type Changes = {
  /** The answer in order: the id of a record to build, or one that left. */
  order: (string | LiveDeleted)[]
  subjects: Subject[]
  hasMore: boolean
}

/** Level 1: the roots whose tree changed, as records or as deleted. */
async function orchestratorChanges(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: Context,
  query: ListChangesInput,
  since: number,
  limit: number
): Promise<Changes> {
  const { viewer, at, ownership } = context
  const { roots } = await levelOneTree(tx, tenantId, viewer.readable, at)
  const { changed } = await changesSince(
    tx,
    tenantId,
    withDescendants(roots),
    context,
    since
  )
  // An agent can change the counts of every record above it.
  const moved = roots.filter((root) =>
    withDescendants([root]).some((node) => changed.has(node.id))
  )
  const { matching, listed } = await chooseOrchestrators(
    tx,
    tenantId,
    viewer,
    { ...query, scope: query.scope ?? 'mine' },
    ownership,
    moved
  )
  const shown = new Set(listed.map((root) => root.id))
  const page = matching.sort(newestFirst).slice(0, limit)
  const summaries = await repository.agentSummaries(
    tx,
    tenantId,
    page.filter((root) => shown.has(root.id)).map((root) => root.id),
    viewer.readable
  )
  return {
    order: page.map<string | LiveDeleted>(({ id }) =>
      shown.has(id) ? id : { object: 'live.orchestrator', id, deleted: true }
    ),
    subjects: page
      .filter((root) => shown.has(root.id))
      .map((root) => ({ node: root, root, ...summaries.get(root.id)! })),
    hasMore: matching.length > limit,
  }
}

/** Level 2: the orchestrator when its tree changed, then its changed agents. */
async function agentChanges(
  tx: Prisma.TransactionClient,
  tenantId: string,
  context: Context,
  orchestratorId: string,
  since: number,
  limit: number
): Promise<Changes> {
  const { viewer, at, ownership } = context
  const place = await placeOf(tx, tenantId, orchestratorId, viewer.readable, at)
  if (!place || place.node !== place.root) return fail('live/not-found')
  const { root } = place
  const nodes = withDescendants([root])
  const { changed, ended } = await changesSince(
    tx,
    tenantId,
    nodes,
    context,
    since
  )
  // A launch that left is placed where it waited.
  const left = ended.map((launch) => ({
    id: launch.id,
    state: 'queued' as const,
    startedAt: null,
    createdAt: launch.createdAt,
  }))
  const agents = descendants(root).filter((agent) => changed.has(agent.id))
  const all = [
    ...(nodes.some((node) => changed.has(node.id)) ? [root] : []),
    ...[...agents, ...left].sort(agentOrder),
  ]
  const page = all.slice(0, limit)
  await readOwners(tx, tenantId, [root], ownership)
  const gone = new Set(left.map((launch) => launch.id))
  const present = new Set(page.map((entry) => entry.id))
  return {
    order: page.map<string | LiveDeleted>(({ id }) =>
      gone.has(id) ? { object: 'live.agent', id, deleted: true } : id
    ),
    subjects: await Promise.all(
      nodes
        .filter((node) => present.has(node.id))
        .map((node) =>
          node === root
            ? orchestratorSubject(tx, tenantId, root, viewer.readable)
            : subjectOf(node, root)
        )
    ),
    hasMore: all.length > limit,
  }
}

/**
 * The records that changed since a cursor, about level 1 or about one
 * orchestrator. When more changed than `limit`, there is no new cursor: the
 * caller reads the list again (D05).
 */
export async function listChanges(
  organizationId: string,
  viewer: Viewer,
  query: ListChangesInput
): Promise<
  ServiceResult<LiveCursorList<LiveOrchestrator | LiveAgent | LiveDeleted>>
> {
  // Taken before the first read: it is the new cursor.
  const at = Date.now()
  const since = cursorTime(query.since, at)
  if (since.error !== null) return since
  const { orchestrator } = query
  if (orchestrator !== undefined) {
    const filter = (['scope', 'project', 'machine', 'harness'] as const).find(
      (name) => query[name] !== undefined
    )
    if (filter)
      return refused(
        filter,
        `Invalid ${filter}: not taken together with orchestrator.`
      )
  }
  const limit = query.limit ?? LIVE_LIMITS.changes.default
  const context: Context = {
    organizationId,
    viewer,
    at,
    paths: new Set(),
    ownership: newOwnership(),
  }
  const read = await execute(organizationId, async (tx, tenantId) => {
    const changes =
      orchestrator === undefined
        ? await orchestratorChanges(
            tx,
            tenantId,
            context,
            query,
            since.data,
            limit
          )
        : await agentChanges(
            tx,
            tenantId,
            context,
            orchestrator,
            since.data,
            limit
          )
    const loaded = await load(tx, tenantId, context, changes.subjects)
    return { ...changes, records: loaded.records }
  })
  if (read.error !== null) return read
  const { order, records, hasMore } = read.data
  const built = new Map(records.map((record) => [record.id, record]))
  return {
    data: {
      object: 'list',
      url: `/v1/organizations/${organizationId}/delivery/live/changes`,
      has_more: hasMore,
      cursor: hasMore ? null : liveCursor(Math.floor(at / 1000)),
      data: order.map((entry) =>
        typeof entry === 'string' ? built.get(entry)! : entry
      ),
    },
    error: null,
  }
}
