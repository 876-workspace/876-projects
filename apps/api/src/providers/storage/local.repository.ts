import type { File } from '@876/projects/shared/storage/types/files'
async function db() {
  return (await import('../../db/index.js')).prisma
}
export const localFileRepository = {
  links: async (
    appId: string,
    resourceType: string,
    resourceId: string,
    relation?: string
  ) =>
    (await db()).localResourceLink.findMany({
      where: { appId, resourceType, resourceId, relation, deleted: false },
      orderBy: { id: 'asc' },
    }),
  link: async (id: string) =>
    (await db()).localResourceLink.findUnique({ where: { id } }),
  createLink: async (data: {
    id: string
    fileId: string
    appId: string
    resourceType: string
    resourceId: string
    relation: string
    createdBy: string
    createdAt: number
  }) =>
    (await db()).localResourceLink.create({
      data: { ...data, createdAt: BigInt(data.createdAt) },
    }),
  deleteLink: async (id: string) =>
    (await db()).localResourceLink.update({
      where: { id },
      data: { deleted: true },
    }),
  get: async (id: string) =>
    (await db()).localFile.findUnique({ where: { id } }),
  upload: async (uploadId: string) =>
    (await db()).localFile.findUnique({ where: { uploadId } }),
  create: async (
    id: string,
    uploadId: string,
    actorUserId: string,
    expiresAt: Date,
    data: File
  ) =>
    (await db()).localFile.create({
      data: { id, uploadId, actorUserId, expiresAt, data },
    }),
  save: async (id: string, data: File) =>
    (await db()).localFile.update({ where: { id }, data: { data } }),
}
