import { beforeEach } from 'vitest'
import type { CoreTeamPerson } from '@876/projects/providers'

/**
 * The two reads behind a person's project access, for tests that mock Prisma:
 * the organization that owns a tenant, and the people Core lists for it.
 * A person who is not listed is denied, as in production.
 */

/** An active Projects member who is not an organization admin. */
export function corePerson(
  userId: string,
  overrides: Partial<CoreTeamPerson> = {}
): CoreTeamPerson {
  return {
    userId,
    membershipId: `mem_${userId}`,
    organizationRole: 'member',
    status: 'active',
    memberType: 'member',
    projectsAccess: true,
    permissions: [],
    ...overrides,
  }
}

/** `prisma.tenant` for a mocked database, keyed by tenant id. */
export function tenantTable(organizations: Record<string, string>) {
  return {
    findUnique: async ({ where }: { where: { id?: string } }) => {
      const organizationId = where.id ? organizations[where.id] : undefined
      return organizationId ? { id: where.id, organizationId } : null
    },
  }
}

/** Lists these people, keyed by organization, in every test of the file. */
export function stubCoreDirectory(
  organizations: Record<string, CoreTeamPerson[]>
): void {
  beforeEach(async () => {
    // Imported lazily so the file's own vi.mock calls are registered first.
    const [{ setProvidersForTest }, { identityLocal }] = await Promise.all([
      import('../providers/index.js'),
      import('../providers/identity/local.js'),
    ])
    setProvidersForTest({
      identity: {
        ...identityLocal,
        loadCoreTeamPeople: async (organizationId) =>
          organizations[organizationId] ?? [],
      },
    })
  })
}
