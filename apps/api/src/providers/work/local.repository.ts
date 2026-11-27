import { z } from 'zod'
import type { Prisma } from '../../db/generated/prisma/client.js'
async function db() { return (await import('../../db/index.js')).prisma }

export const localWorkKindSchema = z.enum([
  'calendar',
  'event',
  'reminder',
  'event_participant',
  'recurrence_rule',
])
export type LocalWorkKind = z.infer<typeof localWorkKindSchema>
export const localWorkRepository = {
  async list(organizationId: string, kind: LocalWorkKind, parentId?: string) {
    return (await db()).localWorkRecord.findMany({ where: { organizationId, kind, deleted: false,
      ...(parentId ? { parentId } : {}) }, orderBy: { id: 'asc' } })
  },
  async get(organizationId: string, kind: LocalWorkKind, id: string, parentId?: string) {
    return (await db()).localWorkRecord.findFirst({ where: { organizationId, kind, id, deleted: false,
      ...(parentId ? { parentId } : {}) } })
  },
  async save(organizationId: string, kind: LocalWorkKind, id: string, value: object, parentId?: string) {
    const data = JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject
    await (await db()).localWorkRecord.upsert({ where: { id },
      create: { id, organizationId, kind, parentId, data }, update: { data } })
  },
  async remove(organizationId: string, kind: LocalWorkKind, id: string, parentId?: string) {
    await (await db()).localWorkRecord.updateMany({ where: { organizationId, kind, id,
      ...(parentId ? { parentId } : {}) }, data: { deleted: true } })
  },
}
