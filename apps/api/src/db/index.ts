import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

import { PrismaClient } from './generated/prisma/client.js'

const connectionString = process.env.PROJECTS_DATABASE_URL
if (!connectionString)
  throw new Error('PROJECTS_DATABASE_URL is not configured.')

const isWorkers = globalThis.navigator?.userAgent === 'Cloudflare-Workers'

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
  // A Workers request cannot reuse a socket opened by an earlier request, so a
  // pooled connection must not outlive the request that opened it.
  ...(isWorkers ? { maxUses: 1 } : {}),
})
export const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, {
    // The adapter does not read the URL's schema parameter; pass it explicitly.
    schema: new URL(connectionString).searchParams.get('schema') ?? undefined,
  }),
})

export async function disconnectDb() {
  await prisma.$disconnect()
  await pool.end()
}
