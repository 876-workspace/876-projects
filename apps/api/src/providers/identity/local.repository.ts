// Selecting hosted providers must not initialize the local persistence adapter.
async function db() {
  return (await import('../../db/index.js')).prisma
}

export const localIdentityRepository = {
  routingMemberships: async (userId: string) =>
    (await db()).localMembership.findMany({
      where: { userId },
      include: { user: true, organization: true },
      orderBy: { id: 'asc' },
    }),
  user: async (id: string) =>
    (await db()).localUser.findUnique({ where: { id } }),
  userByEmail: async (email: string) =>
    (await db()).localUser.findUnique({ where: { email } }),
  organization: async (id: string) =>
    (await db()).localOrganization.findUnique({ where: { id } }),
  membership: async (organizationId: string, userId: string) =>
    (await db()).localMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { user: true, organization: true },
    }),
  memberships: async (organizationId: string, userId?: string) =>
    (await db()).localMembership.findMany({
      where: { organizationId, ...(userId ? { userId } : {}) },
      include: { user: true, organization: true },
      orderBy: { id: 'asc' },
    }),
  modules: async (organizationId: string) =>
    (await db()).localModule.findMany({
      where: { organizationId, enabled: true },
    }),
  flags: async (organizationId: string) =>
    (await db()).localFeatureFlag.findMany({
      where: { organizationId, enabled: true },
    }),
  session: async (id: string) =>
    (await db()).localSession.findUnique({
      where: { id },
      include: { user: true, organization: true },
    }),
  createSession: async (data: {
    id: string
    userId: string
    organizationId: string
    expiresAt: Date
  }) => (await db()).localSession.create({ data }),
  revokeSession: async (id: string) =>
    (await db()).localSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
}
