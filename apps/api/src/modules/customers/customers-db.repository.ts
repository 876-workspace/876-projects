import { prisma } from '../../db/index.js'

export function getPrisma() {
  return prisma
}
