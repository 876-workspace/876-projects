import type { Request, Response } from 'express'
import { z } from 'zod'
import type { UserListRow } from '@876/projects/contracts'
import { userViews } from '@876/projects/views'

import { getError } from '../../http/errors.js'
import { ACTOR_SESSION_TOKEN_HEADER } from '../../http/person-attestation.js'
import {
  sendProjectsList,
  sendProjectsResult,
  type ServiceResult,
} from '../../http/result.js'
import { getSessionPrincipal } from '../../http/session-auth.js'
import { providers } from '../../providers/index.js'
import type {
  PrismaWhere,
  ViewFieldBuilder,
  ViewFieldMap,
} from '../../platform/views/compile.js'
import { inIdOrder, pageOfIds } from '../../platform/views/id-page.js'
import { listCounts, viewFields } from '../../platform/views/list-counts.js'
import {
  countsSchema,
  openListRequest,
  pageSchema,
  resolveListView,
  type ListRequest,
  type ResourceListHandlers,
} from '../list-views/resource-list.js'
import { projectsPeople } from './teams.controller.js'

/*
 * Members and invitations belong to Core, which can't filter or sort them, so
 * the whole roster is read and the view runs over it here.
 */

/** Core's own permissions for the roster, as the web app checks them. */
const MEMBERS_READ = 'members:read'
const MEMBERS_INVITE = 'members:invite'

type Match = (row: UserListRow) => boolean

/** Whether a row passes the conditions the view compiled to. */
function passes(where: unknown, row: UserListRow): boolean {
  return Object.entries(where as PrismaWhere).every(([key, value]) => {
    if (key === 'match') return (value as Match)(row)
    const parts = [value].flat()
    if (key === 'AND') return parts.every((part) => passes(part, row))
    if (key === 'OR') return parts.some((part) => passes(part, row))
    if (key === 'NOT') return !parts.some((part) => passes(part, row))
    // An unknown condition matches nothing: never more rows than asked for.
    return false
  })
}

/** A role as the list's filter names it. */
const roleKey = (role: string) =>
  role === 'staff' ? 'member' : role.replace('_', '-')

/** One of the chosen values, none of them, or whether there is one at all. */
const choice =
  (read: (row: UserListRow) => string[]): ViewFieldBuilder =>
  ({ operator, value }) => {
    const chosen = (Array.isArray(value) ? value : [value]) as string[]
    const match: Match = (row) => {
      const values = read(row)
      if (operator === 'is-empty') return values.length === 0
      if (operator === 'is-not-empty') return values.length > 0
      const any = values.some((item) => chosen.includes(item))
      return operator === 'is-none-of' || operator === 'has-none' ? !any : any
    }
    return { match }
  }

const nameCondition: ViewFieldBuilder = ({ operator, value }) => {
  const wanted = String(value ?? '').toLowerCase()
  const match: Match = (row) => {
    const name = nameOf(row).toLowerCase()
    switch (operator) {
      case 'contains':
        return name.includes(wanted)
      case 'does-not-contain':
        return !name.includes(wanted)
      case 'starts-with':
        return name.startsWith(wanted)
      case 'ends-with':
        return name.endsWith(wanted)
      case 'is':
        return name === wanted
      case 'is-not':
        return name !== wanted
      case 'is-empty':
        return name === ''
      case 'is-not-empty':
        return name !== ''
      default:
        return false
    }
  }
  return { match }
}

const FIELD_MAP: ViewFieldMap = {
  name: nameCondition,
  status: choice((row) => [row.status]),
  role: choice((row) => [roleKey(row.role)]),
  projectsAccess: ({ value }) => ({
    match: ((row) => row.access?.projectsAccess === value) satisfies Match,
  }),
  memberType: choice((row) =>
    row.access && row.access.memberType !== 'unknown'
      ? [row.access.memberType]
      : []
  ),
  team: choice((row) => row.access?.teams.map(({ id }) => id) ?? []),
}

const SORT_MAP = { name: 'name', createdAt: 'createdAt' }

function nameOf(row: UserListRow): string {
  return (
    [row.firstName, row.lastName].filter(Boolean).join(' ') || row.email || ''
  )
}

/** The token that proves the caller is a person, and never a service key. */
function personToken(req: Request, res: Response): string | undefined {
  return (
    req.header(ACTOR_SESSION_TOKEN_HEADER)?.trim() ||
    (res.locals.projectsAuth
      ? undefined
      : req.header('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1])
  )
}

/** Every member, and every open invitation the caller may see. */
async function readRoster({
  req,
  res,
  organizationId,
}: ListRequest): Promise<ServiceResult<UserListRow[]>> {
  const forbidden = { data: null, error: getError('projects/forbidden') }
  const unavailable = {
    data: null,
    error: getError('projects/identity-unavailable'),
  }
  const session = getSessionPrincipal(res)
  const token = personToken(req, res)
  if (
    !session ||
    !token ||
    session.organizationId !== organizationId ||
    !session.permissions.includes('members.view')
  )
    return forbidden

  const workspace = providers.identity.createHostWorkspaceClient(
    token,
    req.header('x-request-id')
  )
  const me = await workspace.members.retrieveMe(organizationId)
  if (me.error || !me.data) return unavailable
  if (!me.data.permissions.includes(MEMBERS_READ)) return forbidden

  const [members, invites, people] = await Promise.all([
    workspace.members.list(organizationId),
    me.data.permissions.includes(MEMBERS_INVITE) && workspace.invites?.list
      ? workspace.invites.list(organizationId)
      : null,
    projectsPeople(req, res),
  ])
  if (members.error || !members.data || invites?.error) return unavailable

  const access = new Map(people.map((person) => [person.membershipId, person]))
  const rows: UserListRow[] = members.data.data.map((member) => {
    const person = access.get(member.id)
    return {
      object: 'projects.user',
      id: member.id,
      kind: 'member',
      userId: member.user_id,
      firstName: member.first_name,
      lastName: member.last_name,
      email: member.email,
      avatar: member.avatar,
      position: member.position,
      role: member.role,
      status:
        member.status === 'active' || member.status === 'invited'
          ? member.status
          : 'deactivated',
      access: person
        ? {
            projectsAccess: person.projectsAccess,
            memberType: person.memberType,
            teams: person.teams.map(({ id, name, role }) => ({
              id,
              name,
              role,
            })),
            projects: person.projects,
          }
        : null,
      expiresAt: null,
      inviteUrl: null,
      createdAt: member.created_at,
    }
  })
  for (const invite of invites?.data?.data ?? []) {
    if (invite.status !== 'pending') continue
    rows.push({
      object: 'projects.user',
      id: invite.id,
      kind: 'invite',
      userId: null,
      firstName: null,
      lastName: null,
      email: invite.email,
      avatar: null,
      position: null,
      role: invite.role,
      status: 'invited',
      access: null,
      expiresAt: invite.expires_at,
      inviteUrl: invite.url ?? null,
      createdAt: invite.created_at,
    })
  }
  return { data: rows, error: null }
}

const searched = (rows: UserListRow[], q: string | undefined) => {
  const wanted = q?.toLowerCase()
  return wanted
    ? rows.filter((row) =>
        `${nameOf(row)} ${row.email ?? ''}`.toLowerCase().includes(wanted)
      )
    : rows
}

/** Rows in the order the view asks for, then by ID. */
function sorted(rows: UserListRow[], orderBy: readonly object[]) {
  const keys = orderBy.flatMap((entry) => Object.entries(entry))
  const value = (row: UserListRow, key: string) =>
    key === 'createdAt' ? row.createdAt : nameOf(row).toLowerCase()
  return [...rows].sort((a, b) => {
    for (const [key, order] of keys) {
      const [left, right] = [value(a, key), value(b, key)]
      if (left === right) continue
      const direction =
        (typeof order === 'string'
          ? order
          : (order as { sort: string }).sort) === 'desc'
          ? -1
          : 1
      return (left < right ? -1 : 1) * direction
    }
    return a.id < b.id ? -1 : 1
  })
}

const resolve = (request: ListRequest, query: { view?: string }) =>
  resolveListView(request, query, {
    resource: userViews,
    fieldMap: () => FIELD_MAP,
    sortMap: SORT_MAP,
  })

/** The users and open invitations of an organization, on views. */
export const userList: ResourceListHandlers = {
  async list(req: Request, res: Response) {
    const query = z.strictObject(pageSchema).parse(req.query)
    const opened = await openListRequest(req, res)
    if (opened.error !== null) return sendProjectsResult(res, opened)
    const request = opened.data
    const view = query.ids ? null : await resolve(request, query)
    if (view && view.error !== null) return sendProjectsResult(res, view)
    const roster = await readRoster(request)
    if (roster.error !== null) return sendProjectsResult(res, roster)
    let page: { ids: string[]; hasMore: boolean }
    if (view) {
      const matching = searched(roster.data, query.q).filter((row) =>
        passes(view.data.where, row)
      )
      page = pageOfIds(
        sorted(matching, view.data.orderBy).map(({ id }) => id),
        {
          startingAfter: query.starting_after,
          endingBefore: query.ending_before,
          limit: query.limit,
        }
      )
    } else {
      page = { ids: query.ids!, hasMore: false }
    }
    return sendProjectsList(
      res,
      {
        data: {
          items: inIdOrder(roster.data, page.ids),
          hasMore: page.hasMore,
        },
        error: null,
      },
      `${req.baseUrl}${req.path}`
    )
  },

  async counts(req: Request, res: Response) {
    const query = z.strictObject(countsSchema).parse(req.query)
    const opened = await openListRequest(req, res)
    if (opened.error !== null) return sendProjectsResult(res, opened)
    const request = opened.data
    const roster = await readRoster(request)
    if (roster.error !== null) return sendProjectsResult(res, roster)
    const rows = searched(roster.data, query.q)
    return sendProjectsResult(
      res,
      await listCounts({
        resource: userViews,
        params: query,
        groupColumns: {},
        resolve: async (params) => {
          const view = await resolve(request, params)
          return view.error !== null
            ? view
            : { data: view.data.where, error: null }
        },
        countAll: async (wheres) =>
          wheres.map(
            (where) => rows.filter((row) => passes(where, row)).length
          ),
        countBy: async () => [],
      })
    )
  },

  async viewFields(req: Request, res: Response) {
    const opened = await openListRequest(req, res)
    if (opened.error !== null) return sendProjectsResult(res, opened)
    const roster = await readRoster(opened.data)
    if (roster.error !== null) return sendProjectsResult(res, roster)
    const teams = new Map(
      roster.data.flatMap((row) =>
        (row.access?.teams ?? []).map((team) => [team.id, team.name] as const)
      )
    )
    return sendProjectsResult(res, {
      data: viewFields(userViews, {
        team: [...teams]
          .map(([value, label]) => ({ value, label }))
          .sort((a, b) => a.label.localeCompare(b.label)),
      }),
      error: null,
    })
  },
}
