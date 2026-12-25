import { PrismaPg } from '@prisma/adapter-pg'
import { databasePoolConfig } from './connection.js'
import { ObservedPool } from './observed-pool.js'

import { PrismaClient } from './generated/prisma/client.js'
import { recordDatabaseQuery } from './query-count.js'
import { isolateQueryBatching } from './query-batching.js'

const connectionString = process.env.PROJECTS_DATABASE_URL
if (!connectionString)
  throw new Error('PROJECTS_DATABASE_URL is not configured.')

const database = databasePoolConfig(connectionString)
const isWorkers = globalThis.navigator?.userAgent === 'Cloudflare-Workers'

export const pool = new ObservedPool({
  connectionString: database.connectionString,
  connectionTimeoutMillis: 2000,
  // A Workers request cannot use a socket opened by another request. Each
  // connection serves one query and closes, and the pool never makes a caller
  // wait: a waiting caller would get a connection opened inside the request
  // that released one, and Workers cancels that request as hung. Hyperdrive
  // keeps the real database connections, so opening one here is cheap.
  ...(database.options ? { options: database.options } : {}),
  ...(isWorkers ? { maxUses: 1, max: 1000 } : {}),
})
export const prisma = isolateQueryBatching(
  new PrismaClient({
    log: [{ emit: 'event', level: 'query' }],
    transactionOptions: { maxWait: 2000, timeout: 5000 },
    adapter: new PrismaPg(pool, {
      // The adapter does not read the URL's schema parameter; pass it explicitly.
      schema: database.schema,
    }),
  })
)

prisma.$on('query', recordDatabaseQuery)

export async function disconnectDb() {
  await prisma.$disconnect()
  await pool.end()
}
