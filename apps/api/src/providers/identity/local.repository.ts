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
  userByExternalIdentity: async (issuer: string, subject: string) =>
    (
      await (
        await db()
      ).localExternalIdentity.findUnique({
        where: { issuer_subject: { issuer, subject } },
        include: { user: true },
      })
    )?.user ?? null,
  linkExternalIdentity: async (data: {
    id: string
    issuer: string
    subject: string
    userId: string
  }) => (await db()).localExternalIdentity.create({ data }),
  createUser: async (data: {
    id: string
    email: string
    name: string
    passwordHash: string
  }) => (await db()).localUser.create({ data }),
  createMembership: async (data: {
    id: string
    organizationId: string
    userId: string
    role: string
    permissions: string[]
  }) => (await db()).localMembership.create({ data }),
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
  membershipById: async (organizationId: string, id: string) =>
    (await db()).localMembership.findFirst({
      where: { organizationId, id },
      include: { user: true, organization: true },
    }),
  updateMembershipRole: async (
    id: string,
    data: { role: string; memberType: string }
  ) =>
    (await db()).localMembership.update({
      where: { id },
      data,
      include: { user: true, organization: true },
    }),
  deleteMembership: async (id: string) =>
    (await db()).localMembership.delete({ where: { id } }),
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
