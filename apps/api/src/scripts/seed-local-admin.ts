import { randomUUID } from 'node:crypto'
import { projectsPermissionCatalog } from '@876/projects/shared/core/access/catalogs'
import { PROJECTS_MODULE_REGISTRY } from '@876/projects/shared/core/modules'
import { prisma, disconnectDb } from '../db/index.js'
import { hashLocalPassword } from '../providers/identity/local-auth.js'
import { ensure } from '../modules/tenants/index.js'

async function main() {
  if (process.env.IDENTITY_PROVIDER !== 'local') throw new Error('Seed requires IDENTITY_PROVIDER=local.')
  const email = process.env.LOCAL_ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.LOCAL_ADMIN_PASSWORD
  if (!email || !password) throw new Error('Set LOCAL_ADMIN_EMAIL and LOCAL_ADMIN_PASSWORD.')
  const organizationId = process.env.LOCAL_ORGANIZATION_ID || 'org_local'
  const passwordHash = await hashLocalPassword(password)
  await prisma.$transaction(async (tx) => {
    await tx.localOrganization.upsert({ where: { id: organizationId }, update: {},
      create: { id: organizationId, name: 'Local Projects', slug: organizationId } })
    const user = await tx.localUser.upsert({ where: { email }, update: {},
      create: { id: `user_${randomUUID()}`, email, name: 'Local administrator', passwordHash } })
    await tx.localMembership.upsert({ where: { organizationId_userId: { organizationId, userId: user.id } }, update: {},
      create: { id: `mem_${randomUUID()}`, organizationId, userId: user.id, role: 'admin',
        permissions: projectsPermissionCatalog.permissions.map((permission) => permission.key) } })
    for (const module of PROJECTS_MODULE_REGISTRY.modules) await tx.localModule.upsert({
      where: { organizationId_key: { organizationId, key: module.key } }, update: {}, create: { organizationId, key: module.key },
    })
  })
  const tenant = await ensure(organizationId)
  if (tenant.error) throw new Error(tenant.error.message)
  console.log(`Local administrator provisioned for ${organizationId}. Existing passwords and grants were preserved.`)
}

try { await main() } catch (error) {
  console.error(error instanceof Error ? error.message : 'Local seed failed.')
  process.exitCode = 1
} finally { await disconnectDb() }
