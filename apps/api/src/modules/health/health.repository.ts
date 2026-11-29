import { prisma } from '../../db/index.js'

export async function checkDatabaseReadiness(): Promise<void> {
  // A real product table detects an unapplied initial schema as well as outages.
  await prisma.$queryRaw`SELECT id FROM projects_tenants LIMIT 0`
}
