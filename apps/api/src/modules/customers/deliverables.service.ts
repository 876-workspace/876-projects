import { getPrisma } from './customers-db.repository.js'
import { getError, type ProjectsErrorCode } from './kernel/errors.js'
import { generateId } from './kernel/ids.js'
import type { Deliverable } from '../../db/generated/prisma/client.js'
import * as repo from './deliverables.repository.js'
import { createDeliverableSchema, updateDeliverableSchema, transitionDeliverableSchema, listDeliverablesQuerySchema, canTransitionDeliverable, isDeliverableStatus } from './deliverables.schemas.js'
import { serializeDeliverable } from './deliverables.serializers.js'
import { resolveTenant, resolveProject, resolveGoal, resolveRelease, resolveReleaseIssues } from './host-reads.js'
import { z } from 'zod'
import { buildCustomerAppFileCaller, completeCustomerUploadSession, createCustomerResourceLink, createCustomerUploadSession, CUSTOMER_UPLOAD_ROUTES, PROJECTS_CUSTOMERS_SOURCE_APP_ID, type CustomersStorageProvider } from './storage.js'

const evidenceUploadSchema = z.object({ fileName: z.string().trim().min(1).max(1024), contentType: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'text/markdown', 'application/zip']), sizeBytes: z.number().int().positive().max(25 * 1024 * 1024) }).strict()
const evidenceCompleteSchema = z.object({ sessionId: z.string().trim().min(1) }).strict()

export function createDeliverablesService(deps: { prisma?: repo.DeliverablesRepositoryPrisma; now?: () => number; storage?: CustomersStorageProvider } = {}) {
  const db = () => deps.prisma ?? getPrisma()
  const now = () => BigInt(Math.floor((deps.now ?? (() => Date.now() / 1000))()))
  const failure = (code: ProjectsErrorCode) => ({ data: null, error: getError(code) } as const)
  const invalid = () => failure('projects/invalid-request')
  const missing = () => failure('projects/customers-deliverable-not-found')
  async function serialize(row: Deliverable) {
    const [project, goal, release, releaseIssues] = await Promise.all([
      resolveProject(row.tenantId, row.projectId, db()),
      row.goalId ? resolveGoal(row.tenantId, row.goalId, db()) : null,
      row.releaseId ? resolveRelease(row.tenantId, row.releaseId, db()) : null,
      row.releaseId ? resolveReleaseIssues(row.tenantId, row.releaseId, db()) : [],
    ])
    return serializeDeliverable(row, { project, goal, release, releaseIssues })
  }
  async function validateLinks(tenantId: string, engagementId: string, projectId: string, goalId: string | null, releaseId: string | null) {
    if (!await repo.findEngagementForDeliverable(db(), tenantId, engagementId)) return failure('projects/customers-engagement-not-found')
    if (!await resolveProject(tenantId, projectId, db())) return failure('projects/customers-project-not-found')
    if (!await repo.findEngagementProjectLink(db(), tenantId, engagementId, projectId)) return failure('projects/customers-engagement-project-not-found')
    if (goalId) {
      const goal = await resolveGoal(tenantId, goalId, db())
      if (!goal || goal.projectId !== projectId) return failure('projects/customers-deliverable-goal-mismatch')
    }
    if (releaseId) {
      const release = await resolveRelease(tenantId, releaseId, db())
      if (!release || release.projectId !== projectId) return failure('projects/customers-deliverable-release-mismatch')
    }
    return null
  }
  return {
    async createEvidenceUpload(org: string, id: string, actor: string, body: unknown) {
      const parsed = evidenceUploadSchema.safeParse(body)
      if (!parsed.success || !actor) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const row = await repo.findDeliverableById(db(), tenant.id, id)
      if (!row) return missing()
      if (row.status !== 'ready_for_review') return failure('projects/customers-conflict')
      const storage = deps.storage?.()
      return createCustomerUploadSession(storage, { route_key: CUSTOMER_UPLOAD_ROUTES.evidence, owner_type: 'organization', owner_id: org, actor_user_id: actor, source_app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID, file_name: parsed.data.fileName, content_type: parsed.data.contentType, size_bytes: parsed.data.sizeBytes, audience: 'client' })
    },
    async completeEvidenceUpload(org: string, id: string, actor: string, body: unknown) {
      const parsed = evidenceCompleteSchema.safeParse(body)
      if (!parsed.success || !actor) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const row = await repo.findDeliverableById(db(), tenant.id, id)
      if (!row) return missing()
      if (row.status !== 'ready_for_review') return failure('projects/customers-conflict')
      const storage = deps.storage?.()
      const completed = await completeCustomerUploadSession(storage, parsed.data.sessionId)
      if (completed.error) return completed
      const file = completed.data
      if (file.owner_type !== 'organization' || file.owner_id !== org || file.purpose !== 'projects_customer_evidence' || file.audience !== 'app' || file.status !== 'ready') return failure('projects/customers-deliverable-approval-required')
      const caller = buildCustomerAppFileCaller(actor)
      if (caller.error) return caller
      if (!storage) return failure('projects/customers-storage-unavailable')
      const identity = await storage.files.verifyAgreement(file.id, caller.data)
      if (identity.error) return failure(identity.error.code === 'storage/object-changed' ? 'projects/customers-approval-hash-mismatch' : 'projects/customers-storage-unavailable')
      if (identity.data.sha256 !== identity.data.recorded_sha256 || identity.data.object_identity !== identity.data.recorded_object_identity) return failure('projects/customers-approval-hash-mismatch')
      const link = await createCustomerResourceLink(storage, { file_id: file.id, app_id: PROJECTS_CUSTOMERS_SOURCE_APP_ID, resource_type: 'deliverable', resource_id: id, relation: 'acceptance-evidence', owner_type: 'organization', owner_id: org, actor_user_id: actor }, caller.data)
      if (link.error) return link
      return { data: { ...file, sha256: identity.data.sha256, object_identity: identity.data.object_identity }, error: null }
    },
    async list(org: string, query: unknown, engagementId?: string) {
      const parsed = listDeliverablesQuerySchema.safeParse(query)
      if (!parsed.success || (engagementId && parsed.data.engagementId && engagementId !== parsed.data.engagementId)) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const result = await repo.listDeliverables(db(), { ...parsed.data, tenantId: tenant.id, engagementId: engagementId ?? parsed.data.engagementId, limit: parsed.data.limit ?? 50, offset: parsed.data.offset ?? 0 })
      return { data: { ...result, items: await Promise.all(result.items.map(serialize)) }, error: null }
    },
    async get(org: string, id: string) {
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const row = await repo.findDeliverableById(db(), tenant.id, id)
      return row ? { data: await serialize(row), error: null } : missing()
    },
    async create(org: string, body: unknown) {
      const parsed = createDeliverableSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const input = parsed.data
      const error = await validateLinks(tenant.id, input.engagementId, input.projectId, input.goalId ?? null, input.releaseId ?? null)
      if (error) return error
      const row = await repo.createDeliverableRecord(db(), { id: generateId('deliverable'), tenantId: tenant.id, engagementId: input.engagementId, projectId: input.projectId, goalId: input.goalId ?? null, releaseId: input.releaseId ?? null, name: input.name, description: input.description ?? '', targetAt: input.targetAt == null ? null : BigInt(input.targetAt), previewUrl: input.previewUrl ?? null, nowDb: now() })
      return { data: await serialize(row), error: null }
    },
    async update(org: string, id: string, body: unknown) {
      const parsed = updateDeliverableSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const row = await repo.findDeliverableById(db(), tenant.id, id)
      if (!row) return missing()
      if (row.status === 'accepted') return failure('projects/customers-conflict')
      const input = parsed.data
      const error = await validateLinks(tenant.id, row.engagementId, input.projectId ?? row.projectId, input.goalId === undefined ? row.goalId : input.goalId, input.releaseId === undefined ? row.releaseId : input.releaseId)
      if (error) return error
      const { targetAt, ...rest } = input
      const result = await repo.updateDeliverableRecord(db(), tenant.id, id, { ...rest, ...(targetAt !== undefined ? { targetAt: targetAt === null ? null : BigInt(targetAt) } : {}), updatedAt: now() })
      if (result.status === 'not_found') return missing()
      if (result.status !== 'ok') return failure('projects/customers-conflict')
      return { data: await serialize(result.row), error: null }
    },
    async transition(org: string, id: string, body: unknown) {
      const parsed = transitionDeliverableSchema.safeParse(body)
      if (!parsed.success) return invalid()
      const tenant = await resolveTenant(org, db())
      if (!tenant) return failure('projects/tenant-not-found')
      const row = await repo.findDeliverableById(db(), tenant.id, id)
      if (!row) return missing()
      if (parsed.data.status === 'accepted') return failure('projects/customers-deliverable-approval-required')
      if (!isDeliverableStatus(row.status) || !canTransitionDeliverable(row.status, parsed.data.status)) return failure('projects/customers-deliverable-invalid-transition')
      const result = await repo.transitionDeliverableStatusRecord(db(), tenant.id, id, row.status, parsed.data.status, now())
      if (result.status === 'not_found') return missing()
      if (result.status !== 'ok') return failure('projects/customers-conflict')
      return { data: await serialize(result.row), error: null }
    },
  }
}

export type DeliverablesService = ReturnType<typeof createDeliverablesService>
