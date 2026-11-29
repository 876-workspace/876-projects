import type { PrismaClient, Prisma, DocumentRegisterEntry } from '../../db/generated/prisma/client.js'

type Db = Pick<PrismaClient, 'documentRegisterEntry'>
export async function listEntries(db: Db, tenantId: string, subjectType: string, subjectId: string, limit: number, offset: number) {
  const where = { tenantId, subjectType, subjectId }
  const [items, totalCount] = await Promise.all([db.documentRegisterEntry.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit, skip: offset }), db.documentRegisterEntry.count({ where })])
  return { items, totalCount, hasMore: offset + items.length < totalCount }
}
export const findEntry = (db: Db, tenantId: string, id: string) => db.documentRegisterEntry.findFirst({ where: { tenantId, id } })
export const createEntry = (db: Db, data: Prisma.DocumentRegisterEntryUncheckedCreateInput) => db.documentRegisterEntry.create({ data })
export async function updateEntry(db: Db, tenantId: string, id: string, existing: DocumentRegisterEntry, data: Prisma.DocumentRegisterEntryUncheckedUpdateManyInput) {
  const result = await db.documentRegisterEntry.updateMany({ where: { tenantId, id, docType: existing.docType, vaultPointer: existing.vaultPointer, storageFileId: existing.storageFileId, projectsDocId: existing.projectsDocId }, data })
  return result.count ? findEntry(db, tenantId, id) : null
}
export async function deleteEntry(db: Db, tenantId: string, id: string) {
  return (await db.documentRegisterEntry.deleteMany({ where: { tenantId, id } })).count > 0
}
