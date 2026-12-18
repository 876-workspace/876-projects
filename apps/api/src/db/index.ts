import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

import { PrismaClient } from './generated/prisma/client.js'
import { isolateQueryBatching } from './query-batching.js'

const connectionString = process.env.PROJECTS_DATABASE_URL
if (!connectionString)
  throw new Error('PROJECTS_DATABASE_URL is not configured.')

const isWorkers = globalThis.navigator?.userAgent === 'Cloudflare-Workers'

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
  // A Workers request cannot use a socket opened by another request. Each
  // connection serves one query and closes, and the pool never makes a caller
  // wait: a waiting caller would get a connection opened inside the request
  // that released one, and Workers cancels that request as hung. Hyperdrive
  // keeps the real database connections, so opening one here is cheap.
  ...(isWorkers ? { maxUses: 1, max: 1000 } : {}),
})
export const prisma = isolateQueryBatching(
  new PrismaClient({
    adapter: new PrismaPg(pool, {
      // The adapter does not read the URL's schema parameter; pass it explicitly.
      schema: new URL(connectionString).searchParams.get('schema') ?? undefined,
    }),
  })
)

export async function disconnectDb() {
  await prisma.$disconnect()
  await pool.end()
}
