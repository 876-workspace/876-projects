import {
  DOCS_CONTRACT_BATCH_KINDS,
  relationKindsAllowed,
  type DocsContractBatchKind,
  type SoftwareProfile,
} from '@876/projects/contracts'
import { prisma } from '../../db/index.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { bindingIdentityKey } from './software.binding-identity.js'

export type ContractRelationType = 'implements' | 'raises' | 'uses-type'

/** One public contract a discovery adapter found in a repository at a commit. */
export interface ContractEntityInput {
  /** Canonical key from `contractEntityKey`; equal to the page unit key. */
  key: string
  kind: DocsContractBatchKind
  name: string
  /** The package or service directory the contract belongs to. */
  container?: string
  /** The adapter that found it, such as `typescript-sdk` or `express-routes`. */
  adapter: string
  /** Where the contract is declared now. Its identity comes from `key`, not `path`. */
  symbol: {
    path: string
    name: string
    kind?: string | null
    language?: string | null
  }
  fingerprint: string
  fingerprintType?: string | null
  parentKey?: string | null
  relations?: readonly { type: ContractRelationType; toKey: string }[]
  /** What a reader shows, such as a signature or a method and path. */
  details?: Record<string, unknown>
}

export interface ContractEntityRejection {
  key: string
  reason: string
}

export interface ContractEntitiesResult {
  created: number
  updated: number
  unchanged: number
  removed: number
  restored: number
  relations: number
  rejected: ContractEntityRejection[]
}

/** The attributes block an adapter owns on a contract entity. */
interface ContractAttributes {
  adapter: string
  repositoryId: string
  commit: string
  fingerprint: string
  path: string
  container: string | null
}

const CONTRACT_PROFILE: Record<DocsContractBatchKind, SoftwareProfile> = {
  'api-resource': 'http-api',
  'api-endpoint': 'http-api',
  sdk: 'sdk-library',
  'sdk-resource': 'sdk-library',
  'sdk-method': 'sdk-library',
  type: 'generic',
  error: 'generic',
}

type EntityRow = {
  id: string
  key: string
  kind: string
  name: string
  lifecycle: string
  parentEntityId: string | null
  attributes: unknown
}

function isBatchKind(kind: string): kind is DocsContractBatchKind {
  return (DOCS_CONTRACT_BATCH_KINDS as readonly string[]).includes(kind)
}

function contractOf(attributes: unknown): ContractAttributes | null {
  if (!attributes || typeof attributes !== 'object') return null
  const contract = (attributes as { contract?: unknown }).contract
  if (!contract || typeof contract !== 'object') return null
  const value = contract as Partial<ContractAttributes>
  return typeof value.adapter === 'string' &&
    typeof value.repositoryId === 'string'
    ? (value as ContractAttributes)
    : null
}

/**
 * The binding identity of a contract: its key, never its file, so a symbol
 * that moves to another file keeps its binding and its entity.
 */
export function contractBindingIdentity(
  projectId: string,
  repositoryId: string,
  key: string,
  symbolName: string
): string {
  return bindingIdentityKey(
    projectId,
    repositoryId,
    'symbol',
    `contract:${key}`,
    symbolName
  )
}

/**
 * Upserts the contract entities one adapter run found in a repository.
 * Idempotent on key: a batch seen before writes nothing. Each entity keeps
 * one symbol binding whose fingerprint follows the contract. Entities of the
 * same repository and adapter that the batch no longer holds become
 * `lifecycle: 'removed'`; nothing is deleted.
 */
export async function upsertContractEntities(
  tenantId: string,
  projectId: string,
  repositoryId: string,
  commit: string,
  entities: readonly ContractEntityInput[],
  options: {
    db?: Prisma.TransactionClient
    now?: number
    /** Only contracts in these containers can be marked removed (a partial run). */
    scopeContainers?: readonly string[]
  } = {}
): Promise<ContractEntitiesResult> {
  const run = (tx: Prisma.TransactionClient) =>
    upsertInTransaction(
      tx,
      tenantId,
      projectId,
      repositoryId,
      commit,
      entities,
      {
        now: options.now ?? Math.floor(Date.now() / 1000),
        scopeContainers: options.scopeContainers,
      }
    )
  return options.db ? run(options.db) : prisma.$transaction(run)
}

async function upsertInTransaction(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  repositoryId: string,
  commit: string,
  input: readonly ContractEntityInput[],
  options: { now: number; scopeContainers?: readonly string[] }
): Promise<ContractEntitiesResult> {
  const now = BigInt(options.now)
  const result: ContractEntitiesResult = {
    created: 0,
    updated: 0,
    unchanged: 0,
    removed: 0,
    restored: 0,
    relations: 0,
    rejected: [],
  }
  const batch = new Map<string, ContractEntityInput>()
  for (const entity of input) {
    if (!isBatchKind(entity.kind)) {
      result.rejected.push({
        key: entity.key,
        reason: `Kind ${entity.kind} is not a contract kind.`,
      })
      continue
    }
    if (batch.has(entity.key)) {
      result.rejected.push({
        key: entity.key,
        reason: 'The batch holds this key twice; the first one is kept.',
      })
      continue
    }
    batch.set(entity.key, entity)
  }
  const keys = [...batch.keys()]
  const existing = keys.length
    ? ((await tx.softwareEntity.findMany({
        where: { tenantId, projectId, key: { in: keys } },
      })) as EntityRow[])
    : []
  const byKey = new Map(existing.map((row) => [row.key, row]))
  const ids = new Map<string, { id: string; kind: string }>()

  for (const entity of batch.values()) {
    const contract: ContractAttributes = {
      adapter: entity.adapter,
      repositoryId,
      commit,
      fingerprint: entity.fingerprint,
      path: entity.symbol.path,
      container: entity.container ?? null,
    }
    const details = entity.details ?? null
    const row = byKey.get(entity.key)
    if (row && row.kind !== entity.kind) {
      result.rejected.push({
        key: entity.key,
        reason: `An entity of kind ${row.kind} already uses this key.`,
      })
      continue
    }
    if (!row) {
      const created = (await tx.softwareEntity.create({
        data: {
          id: generateId('softwareEntity'),
          tenantId,
          projectId,
          key: entity.key,
          name: entity.name.slice(0, 300),
          kind: entity.kind,
          profile: CONTRACT_PROFILE[entity.kind],
          lifecycle: 'active',
          docDepth: 'stub',
          reviewState: 'accepted',
          origin: 'agent',
          evidenceSource: 'repository',
          confidence: 'high',
          verificationState: 'inferred',
          attributes: {
            contract,
            ...(details ? { details } : {}),
          } as unknown as Prisma.InputJsonValue,
          createdAt: now,
          updatedAt: now,
        },
      })) as EntityRow
      ids.set(entity.key, { id: created.id, kind: entity.kind })
      result.created += 1
    } else {
      ids.set(entity.key, { id: row.id, kind: row.kind })
      const previous = contractOf(row.attributes)
      const restored = row.lifecycle === 'removed'
      const changed =
        restored ||
        row.name !== entity.name.slice(0, 300) ||
        !previous ||
        previous.adapter !== contract.adapter ||
        previous.repositoryId !== contract.repositoryId ||
        previous.fingerprint !== contract.fingerprint ||
        previous.path !== contract.path ||
        (previous.container ?? null) !== contract.container ||
        JSON.stringify(
          (row.attributes as { details?: unknown } | null)?.details ?? null
        ) !== JSON.stringify(details)
      if (changed) {
        const attributes = {
          ...(row.attributes && typeof row.attributes === 'object'
            ? (row.attributes as Record<string, unknown>)
            : {}),
          contract,
          ...(details ? { details } : {}),
        }
        await tx.softwareEntity.update({
          where: { id: row.id },
          data: {
            name: entity.name.slice(0, 300),
            ...(restored ? { lifecycle: 'active' } : {}),
            attributes: attributes as unknown as Prisma.InputJsonValue,
            updatedAt: now,
          },
        })
        result.updated += 1
        if (restored) result.restored += 1
      } else {
        result.unchanged += 1
      }
    }
    await upsertBinding(tx, {
      tenantId,
      projectId,
      repositoryId,
      entityId: ids.get(entity.key)!.id,
      entity,
      now,
    })
  }

  // Parents: a contract may sit under another contract of the batch or the map.
  const referenced = new Set<string>()
  for (const entity of batch.values()) {
    if (entity.parentKey) referenced.add(entity.parentKey)
    for (const relation of entity.relations ?? [])
      referenced.add(relation.toKey)
  }
  const missing = [...referenced].filter((key) => !ids.has(key))
  if (missing.length) {
    const rows = (await tx.softwareEntity.findMany({
      where: { tenantId, projectId, key: { in: missing } },
    })) as EntityRow[]
    for (const row of rows) ids.set(row.key, { id: row.id, kind: row.kind })
  }
  const byId = new Map(existing.map((row) => [row.id, row]))
  for (const entity of batch.values()) {
    const self = ids.get(entity.key)
    if (!self) continue
    if (entity.parentKey) {
      const parent = ids.get(entity.parentKey)
      if (!parent) {
        result.rejected.push({
          key: entity.key,
          reason: `Parent ${entity.parentKey} is not on the map.`,
        })
      } else if (byId.get(self.id)?.parentEntityId !== parent.id) {
        await tx.softwareEntity.update({
          where: { id: self.id },
          data: { parentEntityId: parent.id },
        })
      }
    }
    for (const relation of entity.relations ?? []) {
      const to = ids.get(relation.toKey)
      if (!to) {
        result.rejected.push({
          key: entity.key,
          reason: `${relation.type} target ${relation.toKey} is not on the map.`,
        })
        continue
      }
      if (!relationKindsAllowed(relation.type, self.kind, to.kind)) {
        result.rejected.push({
          key: entity.key,
          reason: `${relation.type} cannot join ${self.kind} to ${to.kind}.`,
        })
        continue
      }
      await tx.softwareEntityRelation.upsert({
        where: {
          fromEntityId_toEntityId_type: {
            fromEntityId: self.id,
            toEntityId: to.id,
            type: relation.type,
          },
        },
        create: {
          id: generateId('softwareEntityRelation'),
          tenantId,
          fromEntityId: self.id,
          toEntityId: to.id,
          type: relation.type,
          confidence: 'confirmed',
          note: null,
          createdAt: now,
        },
        update: {},
      })
      result.relations += 1
    }
  }

  // Removal: contracts of this repository and these adapters that are gone.
  const adapters = new Set([...batch.values()].map((entity) => entity.adapter))
  if (adapters.size) {
    const candidates = (await tx.softwareEntity.findMany({
      where: {
        tenantId,
        projectId,
        kind: { in: [...DOCS_CONTRACT_BATCH_KINDS] },
        lifecycle: { not: 'removed' },
        archivedAt: null,
      },
    })) as EntityRow[]
    for (const row of candidates) {
      if (batch.has(row.key)) continue
      const contract = contractOf(row.attributes)
      if (
        !contract ||
        contract.repositoryId !== repositoryId ||
        !adapters.has(contract.adapter) ||
        (options.scopeContainers &&
          !options.scopeContainers.includes(contract.container ?? '.'))
      )
        continue
      await tx.softwareEntity.update({
        where: { id: row.id },
        data: { lifecycle: 'removed', updatedAt: now },
      })
      result.removed += 1
    }
  }
  return result
}

async function upsertBinding(
  tx: Prisma.TransactionClient,
  input: {
    tenantId: string
    projectId: string
    repositoryId: string
    entityId: string
    entity: ContractEntityInput
    now: bigint
  }
) {
  const { tenantId, projectId, repositoryId, entity, now } = input
  const identityKey = contractBindingIdentity(
    projectId,
    repositoryId,
    entity.key,
    entity.symbol.name
  )
  const binding = await tx.softwareBinding.upsert({
    where: { tenantId_identityKey: { tenantId, identityKey } },
    create: {
      id: generateId('softwareBinding'),
      tenantId,
      repositoryId,
      kind: 'symbol',
      locator: entity.symbol.path,
      identityKey,
      symbolName: entity.symbol.name,
      symbolKind: entity.symbol.kind ?? null,
      language: entity.symbol.language ?? null,
      contractFingerprint: entity.fingerprint,
      fingerprintType: entity.fingerprintType ?? null,
      fingerprintSource: entity.adapter,
      createdAt: now,
    },
    update: {
      locator: entity.symbol.path,
      contractFingerprint: entity.fingerprint,
      fingerprintType: entity.fingerprintType ?? null,
      fingerprintSource: entity.adapter,
    },
  })
  await tx.softwareBindingLink.upsert({
    where: {
      ownerType_ownerId_bindingId_role: {
        ownerType: 'software-entity',
        ownerId: input.entityId,
        bindingId: binding.id,
        role: 'contract',
      },
    },
    create: {
      id: generateId('softwareBindingLink'),
      tenantId,
      projectId,
      bindingId: binding.id,
      ownerType: 'software-entity',
      ownerId: input.entityId,
      role: 'contract',
      evidenceSource: 'repository',
      confidence: 'high',
      verificationState: 'inferred',
      createdAt: now,
      updatedAt: now,
    },
    update: {},
  })
}
