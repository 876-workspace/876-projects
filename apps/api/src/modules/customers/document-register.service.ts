import { getPrisma } from './customers-db.repository.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsErrorCode } from './kernel/errors.js'
import { generateId } from './kernel/ids.js'
import { resolveTenant } from './host-reads.js'
import * as repo from './document-register.repository.js'
import { createDocumentEntrySchema, updateDocumentEntrySchema, listDocumentEntriesSchema, validDocumentReferences } from './document-register.schemas.js'
import { serializeDocumentEntry } from './document-register.serializers.js'

export function createDocumentRegisterService(deps: { prisma?: PrismaClient; now?: () => number } = {}) {
  const db = () => deps.prisma ?? getPrisma()
  const now = () => BigInt(Math.floor((deps.now ?? (() => Date.now() / 1000))()))
  const fail = (code: ProjectsErrorCode) => ({ data: null, error: getError(code) } as const)
  const invalid = () => fail('projects/invalid-request')
  const missing = () => fail('projects/customers-document-entry-not-found')
  return {
    async list(org: string, query: unknown) {
      const parsed = listDocumentEntriesSchema.safeParse(query)
      if (!parsed.success) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return fail('projects/tenant-not-found')
      const { subjectType, subjectId, limit = 50, offset = 0 } = parsed.data
      const result = await repo.listEntries(db(), tenant.id, subjectType, subjectId, limit, offset)
      return { data: { ...result, items: result.items.map(serializeDocumentEntry) }, error: null }
    },
    async get(org: string, id: string) {
      const tenant = await resolveTenant(org, db())
      if (!tenant) return fail('projects/tenant-not-found')
      const row = await repo.findEntry(db(), tenant.id, id)
      return row ? { data: serializeDocumentEntry(row), error: null } : missing()
    },
    async create(org: string, body: unknown) {
      const parsed = createDocumentEntrySchema.safeParse(body)
      if (!parsed.success || !validDocumentReferences(parsed.data)) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return fail('projects/tenant-not-found')
      const timestamp = now()
      const row = await repo.createEntry(db(), { ...parsed.data, id: generateId('documentRegisterEntry'), tenantId: tenant.id, createdAt: timestamp, updatedAt: timestamp })
      return { data: serializeDocumentEntry(row), error: null }
    },
    async update(org: string, id: string, body: unknown) {
      const parsed = updateDocumentEntrySchema.safeParse(body)
      if (!parsed.success) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return fail('projects/tenant-not-found')
      const existing = await repo.findEntry(db(), tenant.id, id)
      if (!existing) return missing()
      if (!validDocumentReferences({ ...existing, ...parsed.data })) return invalid()
      const row = await repo.updateEntry(db(), tenant.id, id, existing, { ...parsed.data, updatedAt: now() })
      return row ? { data: serializeDocumentEntry(row), error: null } : fail('projects/customers-conflict')
    },
    async delete(org: string, id: string) {
      const tenant = await resolveTenant(org, db())
      if (!tenant) return fail('projects/tenant-not-found')
      return await repo.deleteEntry(db(), tenant.id, id) ? { data: { id, deleted: true }, error: null } : missing()
    },
  }
}
export type DocumentRegisterService = ReturnType<typeof createDocumentRegisterService>
