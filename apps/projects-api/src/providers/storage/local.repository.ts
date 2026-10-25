import type { File } from '@876/storage'
async function db() { return (await import('../../db/index.js')).prisma }
export const localFileRepository = {
  get: async (id: string) => (await db()).localFile.findUnique({ where: { id } }),
  upload: async (uploadId: string) => (await db()).localFile.findUnique({ where: { uploadId } }),
  create: async (id: string, uploadId: string, actorUserId: string, expiresAt: Date, data: File) =>
    (await db()).localFile.create({ data: { id, uploadId, actorUserId, expiresAt, data } }),
  save: async (id: string, data: File) => (await db()).localFile.update({ where: { id }, data: { data } }),
}
