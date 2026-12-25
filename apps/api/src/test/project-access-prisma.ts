import { vi } from 'vitest'

type Delegate = Record<string, unknown>

/** A missing method, or a `vi.fn()` whose implementation `resetAllMocks` wiped. */
function needsDefault(fn: unknown): boolean {
  if (typeof fn !== 'function') return true
  const getImpl = (fn as { getMockImplementation?: () => unknown })
    .getMockImplementation
  if (typeof getImpl !== 'function') return false
  return getImpl.call(fn) == null
}

function delegate(prisma: Record<string, unknown>, key: string): Delegate {
  const current = prisma[key]
  if (current && typeof current === 'object') return current as Delegate
  const created: Delegate = {}
  prisma[key] = created
  return created
}

/**
 * Models `evaluateProjectAccess` and `ensureDirectoryIdentity` read.
 * Methods a test already installed are left in place.
 * `projectMember.findMany` falls back to `findFirst` so a roster row the
 * test already returned still grants access.
 */
export function completeProjectAccessPrisma(
  prisma: object,
  options?: {
    organizationForTenant?: (tenantId: string) => string | null
  }
): void {
  const db = prisma as Record<string, unknown>
  const tenant = delegate(db, 'tenant')
  if (needsDefault(tenant.findUnique) || options?.organizationForTenant) {
    const organizationForTenant = options?.organizationForTenant
    tenant.findUnique = vi.fn(
      async (args?: { where?: { id?: string; organizationId?: string } }) => {
        const id = args?.where?.id
        const organizationId =
          args?.where?.organizationId ??
          (id && organizationForTenant ? organizationForTenant(id) : null)
        if (!id && !organizationId) return null
        if (
          id &&
          organizationForTenant &&
          organizationForTenant(id) == null &&
          !args?.where?.organizationId
        )
          return null
        return {
          id: id ?? 'ten_test',
          organizationId: organizationId ?? 'org_test',
        }
      }
    )
  }

  const execution = delegate(db, 'execution')
  if (needsDefault(execution.findFirst)) {
    execution.findFirst = vi.fn(async () => null)
  }

  const projectMember = delegate(db, 'projectMember')
  if (needsDefault(projectMember.findMany)) {
    const findFirst = projectMember.findFirst as
      ((args: unknown) => Promise<unknown>) | undefined
    projectMember.findMany = vi.fn(async (args: unknown) => {
      if (typeof findFirst !== 'function') return []
      const row = await findFirst(args)
      return row ? [row] : []
    })
  }

  const projectTeam = delegate(db, 'projectTeam')
  if (needsDefault(projectTeam.findMany)) {
    projectTeam.findMany = vi.fn(async () => [])
  }
  if (needsDefault(projectTeam.findFirst)) {
    projectTeam.findFirst = vi.fn(async () => null)
  }
}
