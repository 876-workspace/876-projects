import request from 'supertest'
import { expect } from 'vitest'
import { SERVICE_TOKEN_HEADER } from '@876/projects/shared/core/service-auth/claims'
import { LIST_ROW_SCHEMAS } from '@876/projects/contracts'
import { LIST_VIEW_PATHS } from '@876/projects/list-views'
import {
  encodeFilterParam,
  RESOURCE_VIEWS,
  type ViewCondition,
} from '@876/projects/views'

import { createApp } from '../../../application.js'
import { setServiceAuthenticatorForTests } from '../../../http/scoped-auth.js'
import { providers, setProvidersForTest } from '../../../providers/index.js'
import {
  createFakeServiceAuthenticator,
  fakePrincipal,
} from '../../../test/fake-service-auth.js'

type Person = { userId: string; org: string; role: string; edit: boolean }
export type ListKey = keyof typeof LIST_ROW_SCHEMAS
type Query = Record<string, string>

const MODULES = [
  'projects',
  'issues',
  'goals',
  'cycles',
  'delivery',
  'documentation',
  'time-tracking',
  'custom-data',
  'customers',
]

const permissionsOf = ({ edit }: Person) => [
  'projects.view',
  'issues.view',
  'labels.view',
  'delivery.view',
  ...(edit ? ['projects.edit'] : []),
]

export const filter = (...conditions: ViewCondition[]) =>
  encodeFilterParam({ logic: 'and', conditions })

/**
 * An organization with an admin and a member, a stranger from another one, and
 * calls to its lists as the web app makes them.
 */
export function listHarness(prefix: string, scopeOf: (list: ListKey) => Query) {
  const org = `org_${prefix}`
  const otherOrg = `org_${prefix}_other`
  const people = {
    admin: { userId: `usr_${prefix}_admin`, org, role: 'admin', edit: true },
    member: {
      userId: `usr_${prefix}_member`,
      org,
      role: 'member',
      edit: false,
    },
    stranger: {
      userId: `usr_${prefix}_other`,
      org: otherOrg,
      role: 'admin',
      edit: true,
    },
  } satisfies Record<string, Person>
  type Who = keyof typeof people
  const known: Record<string, Person> = people
  const app = createApp()

  const headers = (who: Who, roles: string[] = []) => ({
    [SERVICE_TOKEN_HEADER]: 'service',
    'x-actor-session-token': who,
    'x-actor-user-id': people[who].userId,
    'x-actor-membership-id': `mem_${people[who].userId}`,
    'x-actor-permissions': permissionsOf(people[who]).join(','),
    'x-app-role-keys': roles.join(','),
  })

  const get = (
    who: Who,
    path: string,
    query: Query = {},
    roles: string[] = []
  ) =>
    request(app)
      .get(`/v1/organizations/${org}/${path}`)
      .query(query)
      .set(headers(who, roles))

  const post = (who: Who, path: string, body: object, roles: string[] = []) =>
    request(app)
      .post(`/v1/organizations/${org}/${path}`)
      .send(body)
      .set(headers(who, roles))

  /** The rows of a list, read as the SDK reads them. */
  async function rows<Key extends ListKey>(
    list: Key,
    query: Query = {},
    who: Who = 'admin'
  ) {
    const response = await get(who, LIST_VIEW_PATHS[list], {
      view: 'system:all',
      ...scopeOf(list),
      ...query,
    })
    expect(response.status, JSON.stringify(response.body)).toBe(200)
    const page = response.body.data as { data: unknown[]; has_more: boolean }
    return {
      ids: (page.data as Array<{ id: string }>).map((row) => row.id),
      items: page.data.map((row) => LIST_ROW_SCHEMAS[list].parse(row)),
      hasMore: page.has_more,
    }
  }

  /** Every standard view runs, counts what it shows and has its fields. */
  async function checkViews(list: ListKey) {
    const { systemViews } = RESOURCE_VIEWS[list]!
    const path = LIST_VIEW_PATHS[list]
    const counts = await get('admin', `${path}/counts`, {
      ...scopeOf(list),
      views: systemViews.map((view) => `system:${view.id}`).join(','),
    })
    expect(counts.status, JSON.stringify(counts.body)).toBe(200)
    const counted = counts.body.data.data as { view: string; count: number }[]
    expect(counted).toHaveLength(systemViews.length)
    for (const { view, count } of counted) {
      const page = await rows(list, { view, limit: '100' })
      expect(page.ids, `${list} ${view}`).toHaveLength(count)
    }
    const fields = await get('admin', `${path}/view-fields`, scopeOf(list))
    expect(fields.status, JSON.stringify(fields.body)).toBe(200)
    return fields.body.data.data as Array<{
      id: string
      options?: Array<{ value: string; label: string }>
    }>
  }

  /** The shared test setup puts the real providers back after each test. */
  function signIn(others: Parameters<typeof setProvidersForTest>[0] = {}) {
    setServiceAuthenticatorForTests(
      createFakeServiceAuthenticator({
        service: fakePrincipal({ scopes: ['projects.platform.manage'] }),
      })
    )
    setProvidersForTest({
      ...others,
      identity: {
        ...providers.identity,
        verifySessionToken: async (token) => {
          const person = known[token]
          return person
            ? {
                userId: person.userId,
                organizationId: person.org,
                realm: 'enterprise',
              }
            : null
        },
        resolveSessionAccess: async ({ userId, organizationId }) => {
          const person = Object.values(known).find(
            (entry) => entry.userId === userId && entry.org === organizationId
          )
          if (!person) return { status: 'denied' as const }
          return {
            status: 'ok' as const,
            access: {
              userId,
              organizationId,
              appId: 'app_projects',
              modules: MODULES,
              permissions: permissionsOf(person),
              membershipId: `mem_${userId}`,
              organizationRole: person.role,
              memberType: 'member',
            },
          }
        },
        loadCoreTeamPeople: async (organizationId) =>
          Object.values(known)
            .filter((person) => person.org === organizationId)
            .map((person) => ({
              membershipId: `mem_${person.userId}`,
              userId: person.userId,
              organizationRole: person.role,
              status: 'active' as const,
              memberType: 'member' as const,
              projectsAccess: true,
              permissions: permissionsOf(person),
            })),
      },
      entitlements: {
        resolveModules: async (_org, verified) => [...(verified ?? [])],
        resolveTeamEntitlements: async () => null,
      },
      flags: {
        resolveTeamFlags: async () => new Set(['projects_teams_schema']),
        evaluateTeamFlags: async () => new Set(),
      },
    })
  }

  return { org, otherOrg, people, get, post, rows, checkViews, signIn }
}
