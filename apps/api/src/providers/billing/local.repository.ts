import type { Prisma } from '../../db/generated/prisma/client.js'
import type { ProjectInvoiceDraftEntries } from '@876/projects/providers'
async function db() {
  return (await import('../../db/index.js')).prisma
}

export class LocalInvoiceEntriesConflict extends Error {}

function upsertInvoice(
  db: Pick<Prisma.TransactionClient, 'localInvoice'>,
  organizationId: string,
  idempotencyKey: string,
  requestHash: string,
  id: string,
  data: Prisma.InputJsonObject
) {
  return db.localInvoice.upsert({
    where: {
      organizationId_idempotencyKey: { organizationId, idempotencyKey },
    },
    create: { id, organizationId, idempotencyKey, requestHash, data },
    update: {},
  })
}

export const localInvoiceRepository = {
  get: async (organizationId: string, id: string) =>
    (await db()).localInvoice.findFirst({ where: { organizationId, id } }),
  async create(
    organizationId: string,
    idempotencyKey: string,
    requestHash: string,
    id: string,
    data: Prisma.InputJsonObject
  ) {
    return upsertInvoice(
      await db(),
      organizationId,
      idempotencyKey,
      requestHash,
      id,
      data
    )
  },
  async createProjectDraft(
    entries: ProjectInvoiceDraftEntries,
    organizationId: string,
    idempotencyKey: string,
    requestHash: string,
    id: string,
    data: Prisma.InputJsonObject
  ) {
    const prisma = await db()
    return prisma.$transaction(async (tx) => {
      const invoice = await upsertInvoice(
        tx,
        organizationId,
        idempotencyKey,
        requestHash,
        id,
        data
      )
      if (invoice.requestHash !== requestHash) return invoice

      const billedAt = BigInt(Math.floor(Date.now() / 1000))
      const billed = await tx.timeEntry.updateMany({
        where: {
          tenantId: entries.tenantId,
          projectId: entries.projectId,
          id: { in: [...entries.entryIds] },
          approvalStatus: 'approved',
          billable: true,
          deletedAt: null,
          OR: [{ billedInvoiceId: null }, { billedInvoiceId: invoice.id }],
        },
        data: { billedInvoiceId: invoice.id, billedAt, updatedAt: billedAt },
      })
      if (billed.count !== entries.entryIds.length)
        throw new LocalInvoiceEntriesConflict()
      return invoice
    })
  },
}
