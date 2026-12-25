import type {
  StatusUpdateFeedArticle,
  StatusUpdateFeedChange,
  StatusUpdateFeedItem,
  StatusUpdateFeedQuery,
} from '@876/projects/contracts'
import { getError } from '../../http/errors.js'
import { toDbUnixSeconds, nowUnixSeconds } from '../../platform/timestamps.js'
import { generateId } from '../../platform/ids.js'
import { prisma } from '../../db/index.js'
import type { ServiceResult } from './coordination.service.js'
import {
  canReadSharedScope,
  getAccessibleProjectScope,
  readableTeamIdsFor,
  type KnowledgeActor,
} from '../software/project-access.js'
import {
  selectFeed,
  subjectCanBeFollowed,
  type FeedRow,
} from './status-update-feed.repository.js'

type Input = { tenantId: string; actor: KnowledgeActor }

/** What the caller may read in the feed, or null when they may not open it. */
export async function feedVisibility({ tenantId, actor }: Input) {
  if (actor.kind !== 'person' || actor.denied || !actor.userId) return null
  const [projects, teamIds] = await Promise.all([
    getAccessibleProjectScope(tenantId, actor),
    readableTeamIdsFor(actor),
  ])
  return {
    tenantId,
    userId: actor.userId,
    unrestricted: projects.unrestricted,
    projectIds: [...projects.readableIds],
    teamIds,
    readInitiatives: canReadSharedScope(actor),
  }
}

export function encodeUpdateCursor(
  row: Pick<FeedRow, 'publishedAt' | 'ordinal'>
) {
  return Buffer.from(`${row.publishedAt}.${row.ordinal}`).toString('base64url')
}
export function parseUpdateCursor(cursor: string) {
  if (!/^[A-Za-z0-9_-]{1,96}$/.test(cursor)) return null
  const match = /^([0-9]{1,12})\.([0-9]{1,19})$/.exec(
    Buffer.from(cursor, 'base64url').toString()
  )
  if (!match) return null
  const ordinal = BigInt(match[2]!)
  if (ordinal < 1n || ordinal > 9223372036854775807n) return null
  return { publishedAt: BigInt(match[1]!), ordinal }
}

function summarize(row: FeedRow): StatusUpdateFeedItem {
  return {
    id: row.id,
    subjectId: row.subjectId,
    subjectType: row.subjectType,
    subjectName: row.subjectName,
    health: row.health,
    excerpt: row.excerpt,
    publishedAt: Number(row.publishedAt),
    followed: row.followed,
    directlyFollowed: row.directlyFollowed,
  }
}

export async function listStatusUpdateFeed(
  input: Input,
  query: StatusUpdateFeedQuery
): Promise<
  ServiceResult<{ items: StatusUpdateFeedItem[]; next: string | null }>
> {
  const cursor = query.after ? parseUpdateCursor(query.after) : null
  if (query.after && !cursor)
    return { data: null, error: getError('projects/invalid-request') }
  const scope = await feedVisibility(input)
  if (!scope) return { data: null, error: getError('projects/forbidden') }
  if (query.teamId && scope.teamIds && !scope.teamIds.includes(query.teamId))
    return { data: { items: [], next: null }, error: null }
  const rows = await selectFeed(scope, query, { cursor: cursor ?? undefined })
  const items = rows.slice(0, query.limit)
  return {
    data: {
      items: items.map(summarize),
      next:
        rows.length > query.limit ? encodeUpdateCursor(items.at(-1)!) : null,
    },
    error: null,
  }
}

export async function readFeedUpdate(
  input: Input,
  updateId: string
): Promise<ServiceResult<StatusUpdateFeedArticle>> {
  const scope = await feedVisibility(input)
  if (!scope) return { data: null, error: getError('projects/forbidden') }
  const [row] = await selectFeed(
    scope,
    { mode: 'recent', limit: 1 },
    { updateId }
  )
  if (!row || row.body === null)
    return { data: null, error: getError('projects/status-update-not-found') }
  return {
    data: {
      ...summarize(row),
      body: row.body,
      contentFormat: row.contentFormat,
    },
    error: null,
  }
}

export async function setUpdateFollowing(
  input: Input,
  change: StatusUpdateFeedChange
): Promise<ServiceResult<StatusUpdateFeedChange>> {
  const scope = await feedVisibility(input)
  if (
    !scope ||
    !(await subjectCanBeFollowed(scope, change.subjectType, change.subjectId))
  )
    return { data: null, error: getError('projects/status-update-not-found') }
  const key = {
    tenantId: scope.tenantId,
    userId: scope.userId,
    subjectId: change.subjectId,
    subjectType: change.subjectType,
  }
  await prisma.follower.upsert({
    where: { tenantId_subjectType_subjectId_userId: key },
    create: {
      ...key,
      id: generateId('follower'),
      createdAt: toDbUnixSeconds(nowUnixSeconds()),
      unsubscribed: !change.following,
    },
    update: { unsubscribed: !change.following },
  })
  return { data: change, error: null }
}

export async function hasFollowedUpdates(
  input: Input,
  from: number,
  before: number
) {
  const scope = await feedVisibility(input)
  if (!scope) return false
  return (
    (await selectFeed(scope, { mode: 'following', limit: 1 }, { from, before }))
      .length > 0
  )
}
