import { syncSeed } from '../src/modules/guidance/index.js'
import { prisma } from '../src/db/index.js'

try {
  console.log(JSON.stringify(await syncSeed(), null, 2))
} finally {
  await prisma.$disconnect()
}
