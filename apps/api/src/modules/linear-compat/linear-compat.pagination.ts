import { badInput, unsupported } from './linear-compat.errors.js'

export const MAX_PAGE_SIZE = 250
export const DEFAULT_PAGE_SIZE = 50

export type ConnectionArgs = {
  first?: number | null
  after?: string | null
  last?: number | null
  before?: string | null
  orderBy?: 'createdAt' | 'updatedAt' | null
}

export type PageInfo = {
  hasNextPage: boolean
  hasPreviousPage: boolean
  startCursor: string | null
  endCursor: string | null
}

export type Connection<T> = {
  nodes: T[]
  edges: Array<{ cursor: string; node: T }>
  pageInfo: PageInfo
}

export function encodeCursor(id: string): string {
  return Buffer.from(`876:${id}`, 'utf8').toString('base64url')
}

export function decodeCursor(cursor: string): string {
  const text = Buffer.from(cursor, 'base64url').toString('utf8')
  if (!text.startsWith('876:') || text.length <= 4)
    throw badInput('Invalid pagination cursor.')
  return text.slice(4)
}

export type PageWindow = {
  direction: 'forward' | 'backward'
  limit: number
  cursor: string | null
}

function checkSize(name: string, value: number | null | undefined) {
  if (value === null || value === undefined) return
  if (!Number.isInteger(value) || value < 1 || value > MAX_PAGE_SIZE)
    throw badInput(
      `${name} must be an integer between 1 and ${MAX_PAGE_SIZE}.`
    )
}

/** Validates Relay arguments shared by every connection. */
export function resolveWindow(
  args: ConnectionArgs,
  path: ReadonlyArray<string | number>
): PageWindow {
  checkSize('first', args.first)
  checkSize('last', args.last)
  const hasFirst = args.first !== null && args.first !== undefined
  const hasLast = args.last !== null && args.last !== undefined
  if (hasFirst && hasLast)
    throw unsupported('first and last cannot be combined.', path)
  if (args.after && args.before)
    throw unsupported('after and before cannot be combined.', path)
  if (hasLast || args.before) {
    if (args.after) throw unsupported('last/before cannot use after.', path)
    return {
      direction: 'backward',
      limit: args.last ?? DEFAULT_PAGE_SIZE,
      cursor: args.before ?? null,
    }
  }
  return {
    direction: 'forward',
    limit: args.first ?? DEFAULT_PAGE_SIZE,
    cursor: args.after ?? null,
  }
}

export function buildConnection<T>(
  items: T[],
  idOf: (item: T) => string,
  pageInfo: { hasNextPage: boolean; hasPreviousPage: boolean }
): Connection<T> {
  const edges = items.map((node) => ({
    cursor: encodeCursor(idOf(node)),
    node,
  }))
  return {
    nodes: items,
    edges,
    pageInfo: {
      ...pageInfo,
      startCursor: edges[0]?.cursor ?? null,
      endCursor: edges[edges.length - 1]?.cursor ?? null,
    },
  }
}

/** Pages a fully loaded, tenant-scoped list in memory, ordered newest first. */
export function pageInMemory<T extends { id: string }>(
  rows: T[],
  args: ConnectionArgs,
  path: ReadonlyArray<string | number>,
  timestamps: (row: T) => { createdAt: number; updatedAt: number }
): Connection<T> {
  const window = resolveWindow(args, path)
  const key = args.orderBy === 'updatedAt' ? 'updatedAt' : 'createdAt'
  const sorted = [...rows].sort((a, b) => {
    const diff = timestamps(b)[key] - timestamps(a)[key]
    return diff !== 0 ? diff : b.id < a.id ? -1 : b.id > a.id ? 1 : 0
  })
  let start = 0
  let end = sorted.length
  if (window.cursor) {
    const id = decodeCursor(window.cursor)
    const index = sorted.findIndex((row) => row.id === id)
    if (index < 0) throw badInput('Pagination cursor does not match this list.')
    if (window.direction === 'forward') start = index + 1
    else end = index
  }
  if (window.direction === 'forward') end = Math.min(end, start + window.limit)
  else start = Math.max(start, end - window.limit)
  return buildConnection(sorted.slice(start, end), (row) => row.id, {
    hasNextPage: end < sorted.length,
    hasPreviousPage: start > 0,
  })
}
