import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { generateId as generateCoreId } from '@876/projects/shared/core/lib/id/index'
import { PROJECTS_PRODUCT_MANIFEST } from '@876/projects/product'
import { prisma, disconnectDb } from '../db/index.js'
import { hashLocalPassword } from '../providers/identity/local-auth.js'
import { ensure } from '../modules/tenants/index.js'
import { providerSelections } from '../configuration/providers.js'

/** Creates time-ordered Core-prefixed IDs for local admin seeding. */
export function createLocalAdminIds() {
  return {
    userId: generateCoreId('user'),
    membershipId: generateCoreId('membership'),
  }
}

async function main() {
  if (providerSelections().identity !== 'local')
    throw new Error('Seed requires IDENTITY_PROVIDER=local.')
  const email = process.env.LOCAL_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.LOCAL_ADMIN_PASSWORD
  if (!email || !password)
    throw new Error('Set LOCAL_ADMIN_EMAIL and LOCAL_ADMIN_PASSWORD.')
  const organizationId = process.env.LOCAL_ORGANIZATION_ID || 'org_local'
  const passwordHash = await hashLocalPassword(password)
  const { userId, membershipId } = createLocalAdminIds()
  await prisma.$transaction(async (tx) => {
    await tx.localOrganization.upsert({
      where: { id: organizationId },
      update: {},
      create: {
        id: organizationId,
        name: 'Local Projects',
        slug: organizationId,
      },
    })
    const user = await tx.localUser.upsert({
      where: { email },
      update: {},
      create: {
        id: userId,
        email,
        name: 'Local administrator',
        passwordHash,
      },
    })
    await tx.localMembership.upsert({
      where: { organizationId_userId: { organizationId, userId: user.id } },
      update: {},
      create: {
        id: membershipId,
        organizationId,
        userId: user.id,
        role: 'admin',
        permissions: PROJECTS_PRODUCT_MANIFEST.permissions.map(
          (permission) => permission.key
        ),
      },
    })
    for (const capability of PROJECTS_PRODUCT_MANIFEST.modules)
      await tx.localModule.upsert({
        where: { organizationId_key: { organizationId, key: capability.key } },
        update: {},
        create: { organizationId, key: capability.key },
      })
  })
  const tenant = await ensure(organizationId, { onboarding: true })
  if (tenant.error) throw new Error(tenant.error.message)
  console.log(
    `Local administrator provisioned for ${organizationId}. Existing passwords and grants were preserved.`
  )
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    await main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'Local seed failed.')
    process.exitCode = 1
  } finally {
    await disconnectDb()
  }
}
