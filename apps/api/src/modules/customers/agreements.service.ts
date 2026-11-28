import { getPrisma } from './customers-db.repository.js'
import { readAgreementFile } from './agreement-file.js'
import type { PrismaClient } from '../../db/generated/prisma/client.js'
import { getError } from './kernel/errors.js'
import { retrieveBillingCustomer, type CustomersBilling } from './billing.js'
import { resolveTenant } from './host-reads.js'
import * as repo from './agreements.repository.js'
import { serializeAgreement } from './agreements.serializers.js'
import { createAgreementSchema, updateAgreementSchema, transitionAgreementSchema, agreementUploadSchema, executeAgreementSchema } from './agreements.schemas.js'
import { completeCustomerUploadSession, createCustomerResourceLink, createCustomerUploadSession, CUSTOMER_UPLOAD_ROUTES, PROJECTS_CUSTOMERS_SOURCE_APP_ID, type CustomersStorageProvider } from './storage.js'

type Deps = { prisma?: PrismaClient; billing: CustomersBilling; storage?: CustomersStorageProvider; now?: () => number }
const invalid = () => ({ data: null, error: getError('projects/invalid-request') } as const)
const missing = () => ({ data: null, error: getError('projects/customers-agreement-not-found') } as const)
const conflict = () => ({ data: null, error: getError('projects/customers-conflict') } as const)
const transitions: Record<string, string[]> = { draft: ['internal_review'], internal_review: ['sent'], sent: [], executed: ['superseded', 'expired', 'terminated'] }

export function createAgreementsService(deps: Deps) {
  const db = () => deps.prisma ?? getPrisma()
  const now = () => BigInt(Math.floor((deps.now ?? (() => Date.now() / 1000))()))
  async function tenant(org: string) { return resolveTenant(org, db()) }
  async function find(org: string, id: string) {
    const t = await tenant(org)
    return t ? repo.findAgreement(db(), t.id, id) : null
  }
  return {
    async list(org: string) {
      const t = await tenant(org)
      if (!t) return { data: null, error: getError('projects/tenant-not-found') }
      const rows = await repo.listAgreements(db(), t.id)
      return { data: { items: rows.map(serializeAgreement), hasMore: false, totalCount: rows.length }, error: null }
    },
    async get(org: string, id: string) {
      const row = await find(org, id)
      return row ? { data: serializeAgreement(row), error: null } : missing()
    },
    async create(org: string, body: unknown) {
      const parsed = createAgreementSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const t = await tenant(org)
      if (!t) return { data: null, error: getError('projects/tenant-not-found') }
      const input = parsed.data
      const customer = await retrieveBillingCustomer(deps.billing, org, input.billingCustomerId)
      if (customer.error) return customer
      if (input.engagementId) {
        const engagement = await repo.findAgreementEngagement(db(), t.id, input.engagementId, input.billingCustomerId)
        if (!engagement) return { data: null, error: getError('projects/customers-engagement-not-found') }
      }
      if (input.parentAgreementId) {
        const parent = await repo.findAgreement(db(), t.id, input.parentAgreementId)
        if (!parent) return { data: null, error: getError('projects/customers-agreement-parent-not-found') }
        if (!parent.executedHash || input.type !== 'amendment' || parent.billingCustomerId !== input.billingCustomerId || parent.engagementId !== (input.engagementId ?? null)) return invalid()
      } else if (input.type === 'amendment') return invalid()
      return { data: serializeAgreement(await repo.createAgreement(db(), t.id, input, now())), error: null }
    },
    async update(org: string, id: string, body: unknown) {
      const parsed = updateAgreementSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const row = await find(org, id)
      if (!row) return missing()
      if (row.executedHash) return { data: null, error: getError('projects/customers-agreement-immutable') }
      const { effectiveAt, expiresAt, ...rest } = parsed.data
      const result = await repo.updateAgreementDraft(db(), row, { ...rest, ...(effectiveAt !== undefined ? { effectiveAt: effectiveAt === null ? null : BigInt(effectiveAt) } : {}), ...(expiresAt !== undefined ? { expiresAt: expiresAt === null ? null : BigInt(expiresAt) } : {}), updatedAt: now() })
      if (result.count !== 1) return conflict()
      const updated = await repo.findAgreement(db(), row.tenantId, id)
      return updated ? { data: serializeAgreement(updated), error: null } : missing()
    },
    async transition(org: string, id: string, body: unknown) {
      const parsed = transitionAgreementSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const row = await find(org, id)
      if (!row) return missing()
      if (!transitions[row.status]?.includes(parsed.data.status)) return { data: null, error: getError('projects/customers-agreement-invalid-transition') }
      const result = await repo.transitionAgreement(db(), row, parsed.data.status, now())
      if (result.count !== 1) return conflict()
      const updated = await repo.findAgreement(db(), row.tenantId, id)
      return updated ? { data: serializeAgreement(updated), error: null } : missing()
    },
    async upload(org: string, id: string, actorUserId: string, body: unknown) {
      const parsed = agreementUploadSchema.safeParse(body)
      if (!parsed.success || !actorUserId) return invalid()
      const row = await find(org, id)
      if (!row) return missing()
      if (row.status !== 'sent' || row.executedHash) return { data: null, error: getError('projects/customers-agreement-invalid-transition') }
      const storage = deps.storage?.()
      return createCustomerUploadSession(storage, { route_key: CUSTOMER_UPLOAD_ROUTES.agreement, owner_type: 'organization', owner_id: org, actor_user_id: actorUserId, source_app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID, file_name: parsed.data.fileName, content_type: parsed.data.contentType, size_bytes: parsed.data.sizeBytes, audience: 'client' })
    },
    async execute(org: string, id: string, actorUserId: string, body: unknown) {
      const parsed = executeAgreementSchema.safeParse(body)
      if (!parsed.success || !actorUserId) return invalid()
      const row = await find(org, id)
      if (!row) return missing()
      if (row.status !== 'sent' || row.executedHash) return { data: null, error: getError('projects/customers-agreement-invalid-transition') }
      const storage = deps.storage?.()
      const completed = await completeCustomerUploadSession(storage, parsed.data.sessionId)
      if (completed.error) return completed
      if (completed.data.owner_type !== 'organization' || completed.data.owner_id !== org || completed.data.purpose !== 'projects_customer_agreement') return { data: null, error: getError('projects/customers-agreement-executed-file-required') }
      const file = await readAgreementFile(storage, org, actorUserId, completed.data.id)
      if (file.error) return file
      if (!await repo.findAgreementApproval(db(), row, file.data.id, file.data.sha256, file.data.objectIdentity)) return { data: null, error: getError('projects/customers-agreement-invalid-transition', { description: 'A matching approved internal agreement approval is required.' }) }
      if (!storage) return { data: null, error: getError('projects/customers-storage-unavailable') }
      const retained = await storage.files.retainAgreement(file.data.id, file.data.caller)
      if (retained.error) return { data: null, error: getError('projects/customers-storage-unavailable') }
      const link = await createCustomerResourceLink(storage, { file_id: file.data.id, app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID, resource_type: 'agreement', resource_id: row.id, relation: 'executed-copy', owner_type: 'organization', owner_id: org, actor_user_id: actorUserId }, file.data.caller)
      if (link.error) return link
      const outcome = await repo.executeAgreement(db(), row, file.data, now())
      if (outcome === 'approval_required') return { data: null, error: getError('projects/customers-agreement-invalid-transition', { description: 'A matching approved internal agreement approval is required.' }) }
      if (outcome === 'conflict') return conflict()
      const updated = await repo.findAgreement(db(), row.tenantId, id)
      return updated ? { data: serializeAgreement(updated), error: null } : missing()
    },
  }
}
export type AgreementsService = ReturnType<typeof createAgreementsService>
