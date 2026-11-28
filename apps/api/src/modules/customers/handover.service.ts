import type { ZodError } from 'zod'

import { getPrisma } from './customers-db.repository.js'
import { type ErrorOptions, getError } from './kernel/errors.js'
import { hashHandoverSubject } from './kernel/hash.js'
import { generateId } from './kernel/ids.js'
import type { ServiceResult } from './kernel/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from './kernel/timestamps.js'
import {
  type HostDocsPage,
  type HostReadsPrisma,
  resolveDocsPage,
  resolveTenant,
} from './host-reads.js'
import {
  PROJECTS_CUSTOMERS_SOURCE_APP_ID,
  retrieveCustomerStorageFile,
  type CustomersStorageProvider,
} from './storage.js'
import {
  createHandoverItemRecord,
  deleteHandoverItemRecord,
  findEngagementForHandover,
  findHandoverItemById,
  findLatestHandoverApproval,
  initializeHandoverItemsInTransaction,
  listHandoverItems,
  updateHandoverItemRecord,
  type CreateHandoverItemRecord,
  type HandoverRepositoryPrisma,
  type UpdateHandoverItemPatch,
} from './handover.repository.js'
import {
  HANDOVER_STANDARD_SEED_CATEGORIES,
  createHandoverItemInputSchema,
  initializeHandoverChecklistSchema,
  updateHandoverItemInputSchema,
  validateHandoverItemSecurity,
} from './handover.schemas.js'
import {
  type DeleteHandoverItemResult,
  type HandoverChecklistDto,
  type HandoverChecklistItemDto,
  serializeHandoverChecklist,
  serializeHandoverChecklistItem,
} from './handover.serializers.js'

const STANDARD_SEED_TITLES: Record<
  (typeof HANDOVER_STANDARD_SEED_CATEGORIES)[number],
  string
> = {
  repo_transfer: 'Repository ownership transferred',
  domain: 'Domain registrar ownership transferred',
  dns: 'DNS records and zone access verified',
  hosting: 'Production hosting and deployment access transferred',
  analytics: 'Analytics and telemetry ownership transferred',
  backups: 'Backup configuration and recovery verified',
  documentation: 'Architecture, runbook, and handover documentation delivered',
}

export interface HandoverActor {
  userId?: string | null
}

export interface HandoverServicePrisma extends HandoverRepositoryPrisma {
  tenant: HostReadsPrisma['tenant']
}

export interface HandoverServiceDeps {
  prisma?: HandoverServicePrisma
  now?: () => number
  /** Typed Storage client; required to attach a storageFileId. */
  storage?: CustomersStorageProvider
  /** Tenant-scoped Docs page lookup; defaults to the host read. */
  resolveDocsPage?: (
    tenantId: string,
    docsPageId: string
  ) => Promise<HostDocsPage | null>
}

export interface HandoverService {
  getChecklist(
    organizationId: string,
    engagementId: string
  ): Promise<ServiceResult<HandoverChecklistDto>>
  initializeChecklist(
    organizationId: string,
    engagementId: string,
    input?: unknown
  ): Promise<ServiceResult<HandoverChecklistDto>>
  createItem(
    organizationId: string,
    engagementId: string,
    input: unknown,
    actor?: HandoverActor
  ): Promise<ServiceResult<HandoverChecklistItemDto>>
  updateItem(
    organizationId: string,
    itemId: string,
    input: unknown,
    actor?: HandoverActor
  ): Promise<ServiceResult<HandoverChecklistItemDto>>
  deleteItem(
    organizationId: string,
    itemId: string
  ): Promise<ServiceResult<DeleteHandoverItemResult>>
}

function fail<T>(
  code: Parameters<typeof getError>[0],
  options?: ErrorOptions
): ServiceResult<T> {
  return {
    data: null,
    error: getError(code, options),
  }
}

function fromZodError<T>(zodError: ZodError, fallback: string): ServiceResult<T> {
  const issue = zodError.issues[0]
  const param =
    issue && issue.path.length > 0 ? issue.path.join('.') : undefined
  return fail('projects/invalid-request', {
    param,
    description: issue?.message ?? fallback,
  })
}

function normalizeActorUserId(userId?: string | null): string | null {
  if (typeof userId !== 'string') return null
  const trimmed = userId.trim()
  return trimmed.length > 0 ? trimmed : null
}

async function resolveTenantOrError(
  organizationId: string,
  prisma: HandoverServicePrisma
) {
  const tenant = await resolveTenant(
    organizationId,
    prisma as unknown as HostReadsPrisma
  )
  if (!tenant) {
    return null
  }
  return tenant
}

export function createHandoverService(
  deps: HandoverServiceDeps = {}
): HandoverService {
  const db = (): HandoverServicePrisma =>
    (deps.prisma ?? getPrisma()) as HandoverServicePrisma
  const now = deps.now ?? nowUnixSeconds

  async function buildChecklistDto(
    prisma: HandoverServicePrisma,
    tenantId: string,
    engagementId: string,
    items: Awaited<ReturnType<typeof listHandoverItems>>
  ): Promise<HandoverChecklistDto> {
    const handoverHash = hashHandoverSubject({ engagementId, items })
    const handoverApproval = await findLatestHandoverApproval(
      prisma,
      tenantId,
      engagementId,
      handoverHash
    )
    return serializeHandoverChecklist({
      engagementId,
      items,
      handoverApproval,
    })
  }

  /** A closed engagement or an approved current checklist is frozen. */
  async function checklistLocked(
    prisma: HandoverServicePrisma,
    tenantId: string,
    engagementId: string
  ): Promise<boolean> {
    const engagement = await findEngagementForHandover(
      prisma,
      tenantId,
      engagementId
    )
    if (engagement?.status === 'closed') return true
    const items = await listHandoverItems(prisma, tenantId, engagementId)
    const approval = await findLatestHandoverApproval(
      prisma,
      tenantId,
      engagementId,
      hashHandoverSubject({ engagementId, items })
    )
    return approval?.decision === 'approved'
  }

  function lockedError<T>(): ServiceResult<T> {
    return fail('projects/customers-conflict', {
      description:
        'The handover checklist is closed or approved and can no longer be edited.',
    })
  }

  /** Storage file and Docs page references must belong to the same tenant. */
  async function validateReferences(
    organizationId: string,
    tenantId: string,
    refs: { storageFileId?: string | null; projectsDocId?: string | null },
    actor?: HandoverActor
  ): Promise<ServiceResult<null>> {
    if (refs.projectsDocId) {
      const page = await (deps.resolveDocsPage ?? resolveDocsPage)(
        tenantId,
        refs.projectsDocId
      )
      if (!page || page.tenantId !== tenantId) {
        return fail('projects/invalid-request', {
          param: 'projectsDocId',
          description: 'The Docs page could not be found for this organization.',
        })
      }
    }
    if (refs.storageFileId) {
      const actorUserId = normalizeActorUserId(actor?.userId)
      if (!actorUserId) {
        return fail('projects/invalid-request', {
          param: 'storageFileId',
          description: 'An authenticated actor is required to attach a file.',
        })
      }
      const storage = deps.storage?.()
      const file = await retrieveCustomerStorageFile(storage, {
        fileId: refs.storageFileId,
        caller: {
          sourceAppId: PROJECTS_CUSTOMERS_SOURCE_APP_ID,
          actorUserId,
          actorOrgId: organizationId,
        },
        audience: 'internal',
      })
      if (file.error) return { data: null, error: file.error }
      if (
        file.data.id !== refs.storageFileId ||
        file.data.owner_type !== 'organization' ||
        file.data.owner_id !== organizationId ||
        file.data.status !== 'ready' ||
        !file.data.purpose?.startsWith('projects_customer_')
      ) {
        return fail('projects/invalid-request', {
          param: 'storageFileId',
          description: 'The file is not a ready customer document of this organization.',
        })
      }
    }
    return { data: null, error: null }
  }

  return {
    async getChecklist(organizationId, engagementId) {
      const prisma = db()
      const tenant = await resolveTenantOrError(organizationId, prisma)
      if (!tenant) {
        return fail('projects/tenant-not-found', {
          param: 'organizationId',
          description: `Tenant not found for organization '${organizationId}'`,
        })
      }

      const engagement = await findEngagementForHandover(
        prisma,
        tenant.id,
        engagementId
      )
      if (!engagement) {
        return fail('projects/customers-engagement-not-found', {
          param: 'engagementId',
          description: `Engagement '${engagementId}' not found`,
        })
      }

      const items = await listHandoverItems(prisma, tenant.id, engagementId)
      return {
        data: await buildChecklistDto(prisma, tenant.id, engagementId, items),
        error: null,
      }
    },

    async initializeChecklist(organizationId, engagementId, input) {
      const parsed = initializeHandoverChecklistSchema.safeParse(input)
      if (!parsed.success) {
        return fromZodError(
          parsed.error,
          'Invalid handover checklist initialization payload'
        )
      }

      const prisma = db()
      const tenant = await resolveTenantOrError(organizationId, prisma)
      if (!tenant) {
        return fail('projects/tenant-not-found', {
          param: 'organizationId',
          description: `Tenant not found for organization '${organizationId}'`,
        })
      }

      const engagement = await findEngagementForHandover(
        prisma,
        tenant.id,
        engagementId
      )
      if (!engagement) {
        return fail('projects/customers-engagement-not-found', {
          param: 'engagementId',
          description: `Engagement '${engagementId}' not found`,
        })
      }

      const nowDb = toDbUnixSeconds(now())
      const seedItems: CreateHandoverItemRecord[] =
        HANDOVER_STANDARD_SEED_CATEGORIES.map((category) => ({
          id: generateId('handoverChecklistItem'),
          tenantId: tenant.id,
          engagementId,
          category,
          title: STANDARD_SEED_TITLES[category],
          status: 'pending',
          required: true,
          vaultPointer: null,
          documentationUrl: null,
          projectsDocId: null,
          storageFileId: null,
          notes: null,
          completedByUserId: null,
          completedAt: null,
          nowDb,
        }))

      const items = await initializeHandoverItemsInTransaction(
        prisma,
        tenant.id,
        engagementId,
        seedItems
      )

      return {
        data: await buildChecklistDto(prisma, tenant.id, engagementId, items),
        error: null,
      }
    },

    async createItem(organizationId, engagementId, input, actor) {
      const parsed = createHandoverItemInputSchema.safeParse(input)
      if (!parsed.success) {
        return fromZodError(parsed.error, 'Invalid handover checklist item')
      }

      const security = validateHandoverItemSecurity(parsed.data)
      if (!security.ok) {
        return fail('projects/customers-invalid-vault-pointer', {
          param: security.param,
          description: security.description,
        })
      }

      const prisma = db()
      const tenant = await resolveTenantOrError(organizationId, prisma)
      if (!tenant) {
        return fail('projects/tenant-not-found', {
          param: 'organizationId',
          description: `Tenant not found for organization '${organizationId}'`,
        })
      }

      const engagement = await findEngagementForHandover(
        prisma,
        tenant.id,
        engagementId
      )
      if (!engagement) {
        return fail('projects/customers-engagement-not-found', {
          param: 'engagementId',
          description: `Engagement '${engagementId}' not found`,
        })
      }

      if (await checklistLocked(prisma, tenant.id, engagementId)) {
        return lockedError()
      }
      const references = await validateReferences(
        organizationId,
        tenant.id,
        parsed.data,
        actor
      )
      if (references.error) return { data: null, error: references.error }

      const status = parsed.data.status ?? 'pending'
      const required = parsed.data.required ?? true
      const nowDb = toDbUnixSeconds(now())
      const completed = status === 'completed'

      const row = await createHandoverItemRecord(prisma, {
        id: generateId('handoverChecklistItem'),
        tenantId: tenant.id,
        engagementId,
        category: parsed.data.category,
        title: parsed.data.title,
        status,
        required,
        vaultPointer: parsed.data.vaultPointer ?? null,
        documentationUrl: parsed.data.documentationUrl ?? null,
        projectsDocId: parsed.data.projectsDocId ?? null,
        storageFileId: parsed.data.storageFileId ?? null,
        notes: parsed.data.notes ?? null,
        completedByUserId: completed ? normalizeActorUserId(actor?.userId) : null,
        completedAt: completed ? nowDb : null,
        nowDb,
      })

      return {
        data: serializeHandoverChecklistItem(row),
        error: null,
      }
    },

    async updateItem(organizationId, itemId, input, actor) {
      const parsed = updateHandoverItemInputSchema.safeParse(input)
      if (!parsed.success) {
        return fromZodError(
          parsed.error,
          'Invalid handover checklist item update'
        )
      }

      const prisma = db()
      const tenant = await resolveTenantOrError(organizationId, prisma)
      if (!tenant) {
        return fail('projects/tenant-not-found', {
          param: 'organizationId',
          description: `Tenant not found for organization '${organizationId}'`,
        })
      }

      const existing = await findHandoverItemById(prisma, tenant.id, itemId)
      if (!existing) {
        return fail('projects/customers-handover-item-not-found', {
          param: 'itemId',
          description: `Handover checklist item '${itemId}' not found`,
        })
      }

      if (await checklistLocked(prisma, tenant.id, existing.engagementId)) {
        return lockedError()
      }
      const references = await validateReferences(
        organizationId,
        tenant.id,
        {
          storageFileId:
            parsed.data.storageFileId !== existing.storageFileId
              ? parsed.data.storageFileId
              : undefined,
          projectsDocId:
            parsed.data.projectsDocId !== existing.projectsDocId
              ? parsed.data.projectsDocId
              : undefined,
        },
        actor
      )
      if (references.error) return { data: null, error: references.error }

      const merged = {
        category: parsed.data.category ?? existing.category,
        title: parsed.data.title ?? existing.title,
        notes:
          parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
        vaultPointer:
          parsed.data.vaultPointer !== undefined
            ? parsed.data.vaultPointer
            : existing.vaultPointer,
        documentationUrl:
          parsed.data.documentationUrl !== undefined
            ? parsed.data.documentationUrl
            : existing.documentationUrl,
        projectsDocId:
          parsed.data.projectsDocId !== undefined
            ? parsed.data.projectsDocId
            : existing.projectsDocId,
        storageFileId:
          parsed.data.storageFileId !== undefined
            ? parsed.data.storageFileId
            : existing.storageFileId,
      }

      const security = validateHandoverItemSecurity(merged)
      if (!security.ok) {
        return fail('projects/customers-invalid-vault-pointer', {
          param: security.param,
          description: security.description,
        })
      }

      const nowDb = toDbUnixSeconds(now())
      const patch: UpdateHandoverItemPatch = {
        updatedAt: nowDb,
      }

      if (parsed.data.category !== undefined) {
        patch.category = parsed.data.category
      }
      if (parsed.data.title !== undefined) {
        patch.title = parsed.data.title
      }
      if (parsed.data.required !== undefined) {
        patch.required = parsed.data.required
      }
      if (parsed.data.vaultPointer !== undefined) {
        patch.vaultPointer = parsed.data.vaultPointer
      }
      if (parsed.data.documentationUrl !== undefined) {
        patch.documentationUrl = parsed.data.documentationUrl
      }
      if (parsed.data.projectsDocId !== undefined) {
        patch.projectsDocId = parsed.data.projectsDocId
      }
      if (parsed.data.storageFileId !== undefined) {
        patch.storageFileId = parsed.data.storageFileId
      }
      if (parsed.data.notes !== undefined) {
        patch.notes = parsed.data.notes
      }
      if (parsed.data.status !== undefined) {
        patch.status = parsed.data.status
        if (parsed.data.status === 'completed') {
          if (existing.status !== 'completed') {
            patch.completedByUserId = normalizeActorUserId(actor?.userId)
            patch.completedAt = nowDb
          }
        } else if (
          existing.status === 'completed' ||
          existing.completedAt !== null ||
          existing.completedByUserId !== null
        ) {
          patch.completedByUserId = null
          patch.completedAt = null
        }
      }

      const updated = await updateHandoverItemRecord(
        prisma,
        tenant.id,
        itemId,
        existing.revision,
        patch
      )

      if (updated.status === 'not_found') {
        return fail('projects/customers-handover-item-not-found', {
          param: 'itemId',
          description: `Handover checklist item '${itemId}' not found`,
        })
      }
      if (updated.status === 'conflict') {
        return fail('projects/customers-conflict', {
          param: 'itemId',
          description: `Handover checklist item '${itemId}' was modified concurrently`,
        })
      }

      return {
        data: serializeHandoverChecklistItem(updated.row),
        error: null,
      }
    },

    async deleteItem(organizationId, itemId) {
      const prisma = db()
      const tenant = await resolveTenantOrError(organizationId, prisma)
      if (!tenant) {
        return fail('projects/tenant-not-found', {
          param: 'organizationId',
          description: `Tenant not found for organization '${organizationId}'`,
        })
      }

      const existing = await findHandoverItemById(prisma, tenant.id, itemId)
      if (existing && (await checklistLocked(prisma, tenant.id, existing.engagementId))) {
        return lockedError()
      }
      const deleted = await deleteHandoverItemRecord(prisma, tenant.id, itemId)
      if (!deleted) {
        return fail('projects/customers-handover-item-not-found', {
          param: 'itemId',
          description: `Handover checklist item '${itemId}' not found`,
        })
      }

      return {
        data: {
          object: 'projects.handover-checklist-item',
          id: itemId,
          deleted: true,
        },
        error: null,
      }
    },
  }
}
