import 'server-only'

import type { ViewRecordKind } from '@876/projects/views'

import { loadMemberLabels } from '@/features/projects/member-labels'
import { projects } from '@/lib/clients/projects'

import type { ListViewActor } from './view-api'

const PAGE_SIZE = 50

type Query = {
  /** Teams are picked in forms only; no view field names one. */
  record: ViewRecordKind | 'team'
  q?: string
  cursor?: string
  ids?: readonly string[]
  projectId?: string
}
type Option = { value: string; label: string }
type Page = { options: Option[]; nextCursor: string | null }
type Result =
  | { data: Page; error: null }
  | { data: null; error: { code: string; message: string } }

const page = (options: Option[], nextCursor: string | null = null): Result => ({
  data: { options, nextCursor },
  error: null,
})

/** One page of the records a relation filter can name, as the caller sees them. */
export async function loadViewOptions(
  orgId: string,
  actor: ListViewActor,
  query: Query
): Promise<Result> {
  switch (query.record) {
    case 'person':
      return people(orgId, query)
    case 'customer':
      return customers(orgId, query)
    case 'issue':
      return issues(orgId, query)
    default: {
      const { record, ...search } = query
      const result = await projects.listViews.options(
        orgId,
        { record, ...search },
        actor
      )
      return result.error
        ? { data: null, error: result.error }
        : page(result.data.data, result.data.next_cursor)
    }
  }
}

async function people(orgId: string, query: Query): Promise<Result> {
  const result = await loadMemberLabels(orgId)
  if (result.error) return { data: null, error: result.error }
  if (query.ids)
    return page(
      query.ids.flatMap((id) =>
        result.labels[id] ? [{ value: id, label: result.labels[id] }] : []
      )
    )
  const needle = query.q?.toLowerCase()
  const matches = (result.memberOptions ?? [])
    .filter((member) => !needle || member.label.toLowerCase().includes(needle))
    .toSorted(
      (a, b) =>
        a.label.localeCompare(b.label) || a.userId.localeCompare(b.userId)
    )
  const start = query.cursor
    ? matches.findIndex((member) => member.userId === query.cursor) + 1
    : 0
  const shown = matches.slice(start, start + PAGE_SIZE)
  return page(
    shown.map((member) => ({ value: member.userId, label: member.label })),
    matches.length > start + PAGE_SIZE ? (shown.at(-1)?.userId ?? null) : null
  )
}

async function customers(orgId: string, query: Query): Promise<Result> {
  if (query.ids) {
    const found = await Promise.all(
      query.ids.map((id) => projects.customers.get(orgId, id))
    )
    return page(
      found.flatMap(({ data }) =>
        data ? [{ value: data.id, label: data.name }] : []
      )
    )
  }
  const result = await projects.customers.list(orgId, {
    q: query.q || undefined,
    limit: PAGE_SIZE,
    startingAfter: query.cursor,
  })
  if (result.error) return { data: null, error: result.error }
  const rows = result.data.data
  return page(
    rows.map((customer) => ({ value: customer.id, label: customer.name })),
    result.data.has_more ? (rows.at(-1)?.id ?? null) : null
  )
}

async function issues(orgId: string, query: Query): Promise<Result> {
  const label = (issue: { identifier: string; title: string }) =>
    `${issue.identifier} ${issue.title}`
  if (query.ids) {
    const found = await Promise.all(
      query.ids.map((id) => projects.issues.retrieve(orgId, id))
    )
    return page(
      found.flatMap(({ data }) =>
        data ? [{ value: data.id, label: label(data) }] : []
      )
    )
  }
  const result = await projects.issues.list(orgId, {
    q: query.q || undefined,
    limit: PAGE_SIZE,
    startingAfter: query.cursor,
  })
  if (result.error) return { data: null, error: result.error }
  const rows = result.data.data
  return page(
    rows.map((issue) => ({ value: issue.id, label: label(issue) })),
    result.data.has_more ? (rows.at(-1)?.id ?? null) : null
  )
}
