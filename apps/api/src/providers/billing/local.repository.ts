import type { Prisma } from '../../db/generated/prisma/client.js'
async function db() { return (await import('../../db/index.js')).prisma }
export const localInvoiceRepository = {
  get: async (organizationId: string, id: string) => (await db()).localInvoice.findFirst({ where: { organizationId, id } }),
  async create(organizationId: string, idempotencyKey: string, requestHash: string, id: string, data: Prisma.InputJsonObject) {
    return (await db()).localInvoice.upsert({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      create: { id, organizationId, idempotencyKey, requestHash, data }, update: {} })
  },
}
