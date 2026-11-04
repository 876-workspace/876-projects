import { syncSeed } from '../modules/guidance/index.js'
import { prisma } from '../db/index.js'

try {
  console.log(JSON.stringify(await syncSeed(), null, 2))
} finally {
  await prisma.$disconnect()
}
