import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'

import { PrismaClient } from './generated/prisma/client.js'

const connectionString = process.env.PROJECTS_DATABASE_URL
if (!connectionString)
  throw new Error('PROJECTS_DATABASE_URL is not configured.')

export const pool = new Pool({
  connectionString,
  connectionTimeoutMillis: 5000,
})
export const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

export async function disconnectDb() {
  await prisma.$disconnect()
  await pool.end()
}
