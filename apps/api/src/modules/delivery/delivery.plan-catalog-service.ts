import { z } from 'zod'
import {
  planBucketSchema,
  planPriceSchema,
  updateAiPlanInputSchema as updateInputShape,
  upsertAiPlanInputSchema as upsertInputShape,
  type AiPlan,
  type AiPlanList,
  type AiPlanResult,
  type ImportAiPlansResult,
  type ListAiPlansQuery,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  nullableFromDbUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as repository from './delivery.plan-catalog-repository.js'
import { resolveEnabledTenant, type ServiceResult } from './delivery.service.js'

type PlanInput = z.output<typeof upsertInputShape>
type PlanUpdateInput = z.output<typeof updateInputShape>

const pricesSchema = z.array(planPriceSchema)
const bucketsSchema = z.array(planBucketSchema)

/** Thrown inside a transaction so every change of the batch rolls back. */
class CatalogRejection extends Error {
  constructor(readonly error: ProjectsError) {
    super(error.message)
  }
}

function invalid(message: string): CatalogRejection {
  return new CatalogRejection(getError('projects/invalid-request', { message }))
}

export function normalizeAliasKey(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase()
}

function slugifyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function serializeAiPlan(
  row: repository.AiPlanRow,
  familyNames: Map<string, string> = new Map()
): AiPlan {
  return {
    id: row.id,
    tenantId: row.tenantId,
    shared: row.tenantId === null,
    providerKey: row.providerKey,
    modelDeveloperKey: row.modelDeveloperKey,
    key: row.key,
    name: row.name,
    aliases: row.aliases.map((alias) => alias.alias),
    families: row.families.map((family) => ({
      familyKey: family.familyKey,
      familyName: familyNames.get(family.familyKey) ?? null,
      notes: family.notes,
    })),
    kind: row.kind as AiPlan['kind'],
    status: row.status as AiPlan['status'],
    prices: pricesSchema.parse(row.prices),
    buckets: bucketsSchema.parse(row.buckets),
    trainsOnInputsByDefault: row.trainsOnInputsByDefault,
    optOutAvailable: row.optOutAvailable,
    zeroRetentionAvailable: row.zeroRetentionAvailable,
    supersedesPlanId: row.supersedesPlanId,
    effectiveFrom: nullableFromDbUnixSeconds(row.effectiveFrom),
    effectiveTo: nullableFromDbUnixSeconds(row.effectiveTo),
    sourceUrl: row.sourceUrl,
    checkedAt: nullableFromDbUnixSeconds(row.checkedAt),
    notes: row.notes,
    createdAt: fromDbUnixSeconds(row.createdAt),
    updatedAt: fromDbUnixSeconds(row.updatedAt),
  }
}

function nullableTimestamp(
  value: number | null | undefined
): bigint | null | undefined {
  if (value === undefined) return undefined
  return value === null ? null : toDbUnixSeconds(value)
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

function sameValue(current: unknown, next: unknown): boolean {
  if (typeof current === 'bigint' || typeof next === 'bigint') {
    return String(current ?? null) === String(next ?? null)
  }
  return stableJson(current ?? null) === stableJson(next ?? null)
}

type PlanPatch = repository.AiPlanFields

function definedFields(patch: PlanPatch): PlanPatch {
  return Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined)
  ) as PlanPatch
}

function changedFields(
  existing: repository.AiPlanRow,
  patch: PlanPatch
): PlanPatch {
  const current = existing as unknown as Record<string, unknown>
  return Object.fromEntries(
    Object.entries(patch).filter(
      ([field, value]) => !sameValue(current[field], value)
    )
  ) as PlanPatch
}

function buildPatch(
  input: Partial<PlanInput>,
  now: bigint,
  existing: repository.AiPlanRow | null,
  supersedesPlanId: string | undefined
): PlanPatch {
  const effectiveTo = nullableTimestamp(input.effectiveTo)
  const retiringNow =
    input.status === 'retired' &&
    effectiveTo === undefined &&
    (existing?.effectiveTo ?? null) === null
  return definedFields({
    modelDeveloperKey: input.modelDeveloperKey,
    name: input.name,
    kind: input.kind,
    status: input.status,
    prices: input.prices,
    buckets: input.buckets,
    trainsOnInputsByDefault: input.trainsOnInputsByDefault,
    optOutAvailable: input.optOutAvailable,
    zeroRetentionAvailable: input.zeroRetentionAvailable,
    supersedesPlanId,
    effectiveFrom: nullableTimestamp(input.effectiveFrom),
    effectiveTo: retiringNow ? now : effectiveTo,
    sourceUrl: input.sourceUrl,
    checkedAt: nullableTimestamp(input.checkedAt),
    notes: input.notes,
  })
}

function normalizedFamilies(
  families: Array<{ familyKey: string; notes?: string | null }>
): Array<{ familyKey: string; notes: string | null }> {
  return families.map((family) => ({
    familyKey: family.familyKey,
    notes: family.notes ?? null,
  }))
}

function familiesEqual(
  existing: repository.AiPlanRow['families'],
  next: Array<{ familyKey: string; notes: string | null }>
): boolean {
  if (existing.length !== next.length) return false
  const byKey = new Map(existing.map((f) => [f.familyKey, f.notes ?? null]))
  return next.every(
    (entry) =>
      byKey.has(entry.familyKey) && byKey.get(entry.familyKey) === entry.notes
  )
}

function normalizedAliases(
  planName: string,
  aliases: string[]
): Array<{ alias: string; aliasKey: string }> {
  const ownNameKey = normalizeAliasKey(planName)
  const wanted = new Map<string, string>()
  for (const alias of aliases) {
    const aliasKey = normalizeAliasKey(alias)
    if (!aliasKey || aliasKey === ownNameKey) continue
    if (!wanted.has(aliasKey)) wanted.set(aliasKey, alias.trim())
  }
  return [...wanted].map(([aliasKey, alias]) => ({ alias, aliasKey }))
}

function aliasesEqual(
  existing: repository.AiPlanRow['aliases'],
  next: Array<{ alias: string; aliasKey: string }>
): boolean {
  if (existing.length !== next.length) return false
  const byKey = new Map(existing.map((a) => [a.aliasKey, a.alias]))
  return next.every(
    (entry) => byKey.has(entry.aliasKey) && byKey.get(entry.aliasKey) === entry.alias
  )
}

async function applyPlan(
  tx: repository.Db,
  tenantId: string,
  input: PlanInput,
  now: bigint
): Promise<{ outcome: AiPlanResult['outcome']; row: repository.AiPlanRow }> {
  const key = input.key ?? slugifyName(input.name)
  if (!key) throw invalid('A plan key could not be derived from the name.')

  const existing = await repository.findPlanByKey(
    tx,
    tenantId,
    input.providerKey,
    key
  )

  let predecessor: repository.AiPlanRow | null = null
  if (input.supersedesKey !== undefined) {
    if (input.supersedesKey === key) {
      throw invalid('A plan cannot supersede itself.')
    }
    predecessor = await repository.findPlanByKey(
      tx,
      tenantId,
      input.providerKey,
      input.supersedesKey
    )
    if (!predecessor) {
      throw invalid('The plan named by supersedesKey does not exist.')
    }
  }

  const patch = buildPatch(input, now, existing, predecessor?.id)
  let row: repository.AiPlanRow
  let changed: boolean
  if (existing) {
    const delta = changedFields(existing, patch)
    changed = Object.keys(delta).length > 0
    row = changed
      ? await repository.updatePlan(tx, existing.id, delta, now)
      : existing
  } else {
    changed = true
    row = await repository.createPlan(tx, {
      id: generateId('aiPlan'),
      tenantId,
      providerKey: input.providerKey,
      key,
      now,
      ...patch,
      name: input.name,
      kind: input.kind,
      status: input.status ?? 'active',
    })
  }

  const ownNameKey = normalizeAliasKey(row.name)
  const known = new Set(row.aliases.map((alias) => alias.aliasKey))
  const wanted = new Map<string, string>()
  for (const alias of [
    ...(input.aliases ?? []),
    ...(predecessor
      ? [predecessor.name, ...predecessor.aliases.map((a) => a.alias)]
      : []),
  ]) {
    const aliasKey = normalizeAliasKey(alias)
    if (aliasKey === ownNameKey || known.has(aliasKey)) continue
    if (!wanted.has(aliasKey)) wanted.set(aliasKey, alias.trim())
  }
  await repository.addAliases(tx, {
    tenantId,
    planId: row.id,
    aliases: [...wanted].map(([aliasKey, alias]) => ({
      id: generateId('aiPlanAlias'),
      alias,
      aliasKey,
    })),
    now,
  })

  let familiesChanged = false
  if (input.families !== undefined) {
    const nextFamilies = normalizedFamilies(input.families)
    if (!existing || !familiesEqual(row.families, nextFamilies)) {
      await repository.replacePlanFamilies(tx, {
        planId: row.id,
        families: nextFamilies.map((entry) => ({
          id: generateId('aiPlanModelFamily'),
          ...entry,
        })),
        now,
      })
      familiesChanged = true
    }
  }

  let predecessorChanged = false
  if (
    predecessor &&
    row.status === 'active' &&
    (predecessor.status === 'active' || predecessor.status === 'draft')
  ) {
    await repository.updatePlan(
      tx,
      predecessor.id,
      {
        status: 'renamed',
        ...(predecessor.effectiveTo === null
          ? { effectiveTo: row.effectiveFrom ?? now }
          : {}),
      },
      now
    )
    predecessorChanged = true
  }

  const outcome =
    existing === null
      ? 'created'
      : changed || wanted.size > 0 || familiesChanged || predecessorChanged
        ? 'updated'
        : 'unchanged'
  const fresh = await repository.findPlanById(tx, tenantId, row.id)
  if (!fresh) throw invalid('The plan could not be read back.')
  return { outcome, row: fresh }
}

async function applyPlans(
  organizationId: string,
  inputs: PlanInput[]
): Promise<ServiceResult<AiPlanResult[]>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = toDbUnixSeconds(nowUnixSeconds())
  try {
    const results = await repository.inTransaction(async (tx) => {
      const applied: Array<{
        outcome: AiPlanResult['outcome']
        row: repository.AiPlanRow
      }> = []
      for (const input of inputs) {
        applied.push(await applyPlan(tx, tenant.data.id, input, now))
      }
      const familyNames = await repository.findFamilyNamesByKeys(
        applied.flatMap(({ row }) => row.families.map((f) => f.familyKey)),
        tx
      )
      return applied.map(({ outcome, row }) => ({
        outcome,
        plan: serializeAiPlan(row, familyNames),
      }))
    })
    return { data: results, error: null }
  } catch (error) {
    if (error instanceof CatalogRejection) {
      return { data: null, error: error.error }
    }
    throw error
  }
}

export async function upsertAiPlan(
  organizationId: string,
  input: PlanInput
): Promise<ServiceResult<AiPlanResult>> {
  const result = await applyPlans(organizationId, [input])
  if (result.error) return result
  return { data: result.data[0] as AiPlanResult, error: null }
}

export async function importAiPlans(
  organizationId: string,
  input: { plans: PlanInput[] }
): Promise<ServiceResult<ImportAiPlansResult>> {
  const result = await applyPlans(organizationId, input.plans)
  if (result.error) return result
  return { data: { results: result.data }, error: null }
}

export async function updateAiPlan(
  organizationId: string,
  planId: string,
  input: PlanUpdateInput
): Promise<ServiceResult<AiPlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = toDbUnixSeconds(nowUnixSeconds())
  try {
    const plan = await repository.inTransaction(async (tx) => {
      const existing = await repository.findPlanById(tx, tenant.data.id, planId)
      if (!existing) {
        throw new CatalogRejection(getError('projects/ai-plan-not-found'))
      }
      if (existing.tenantId === null) {
        throw new CatalogRejection(getError('projects/ai-plan-shared'))
      }

      const patch = buildPatch(input, now, existing, undefined)
      const delta = changedFields(existing, patch)
      let row =
        Object.keys(delta).length > 0
          ? await repository.updatePlan(tx, existing.id, delta, now)
          : existing

      if (input.aliases !== undefined) {
        const nextAliases = normalizedAliases(row.name, input.aliases)
        if (!aliasesEqual(row.aliases, nextAliases)) {
          await repository.replaceAliases(tx, {
            tenantId: tenant.data.id,
            planId: row.id,
            aliases: nextAliases.map((entry) => ({
              id: generateId('aiPlanAlias'),
              ...entry,
            })),
            now,
          })
        }
      }

      if (input.families !== undefined) {
        const nextFamilies = normalizedFamilies(input.families)
        if (!familiesEqual(row.families, nextFamilies)) {
          await repository.replacePlanFamilies(tx, {
            planId: row.id,
            families: nextFamilies.map((entry) => ({
              id: generateId('aiPlanModelFamily'),
              ...entry,
            })),
            now,
          })
        }
      }

      const fresh = await repository.findPlanById(tx, tenant.data.id, row.id)
      if (!fresh) throw invalid('The plan could not be read back.')
      row = fresh
      const familyNames = await repository.findFamilyNamesByKeys(
        row.families.map((f) => f.familyKey),
        tx
      )
      return serializeAiPlan(row, familyNames)
    })
    return { data: plan, error: null }
  } catch (error) {
    if (error instanceof CatalogRejection) {
      return { data: null, error: error.error }
    }
    throw error
  }
}

export async function retireAiPlan(
  organizationId: string,
  planId: string
): Promise<ServiceResult<AiPlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const now = toDbUnixSeconds(nowUnixSeconds())
  try {
    const plan = await repository.inTransaction(async (tx) => {
      const existing = await repository.findPlanById(tx, tenant.data.id, planId)
      if (!existing) {
        throw new CatalogRejection(getError('projects/ai-plan-not-found'))
      }
      if (existing.tenantId === null) {
        throw new CatalogRejection(getError('projects/ai-plan-shared'))
      }
      const row =
        existing.status === 'retired' && existing.effectiveTo !== null
          ? existing
          : await repository.updatePlan(
              tx,
              existing.id,
              {
                status: 'retired',
                effectiveTo: existing.effectiveTo ?? now,
              },
              now
            )
      const familyNames = await repository.findFamilyNamesByKeys(
        row.families.map((f) => f.familyKey),
        tx
      )
      return serializeAiPlan(row, familyNames)
    })
    return { data: plan, error: null }
  } catch (error) {
    if (error instanceof CatalogRejection) {
      return { data: null, error: error.error }
    }
    throw error
  }
}

export async function listAiPlans(
  organizationId: string,
  query: ListAiPlansQuery = {}
): Promise<ServiceResult<AiPlanList>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const rows = await repository.listPlans(tenant.data.id, {
    ...(query.providerKey ? { providerKey: query.providerKey } : {}),
    ...(query.kind ? { kind: query.kind } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.name
      ? { name: query.name, aliasKey: normalizeAliasKey(query.name) }
      : {}),
  })
  const familyNames = await repository.findFamilyNamesByKeys(
    rows.flatMap((row) => row.families.map((f) => f.familyKey))
  )
  return {
    data: { plans: rows.map((row) => serializeAiPlan(row, familyNames)) },
    error: null,
  }
}

export async function retrieveAiPlan(
  organizationId: string,
  planId: string
): Promise<ServiceResult<AiPlan>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant
  const row = await repository.retrievePlan(tenant.data.id, planId)
  if (!row) return { data: null, error: getError('projects/ai-plan-not-found') }
  const familyNames = await repository.findFamilyNamesByKeys(
    row.families.map((f) => f.familyKey)
  )
  return { data: serializeAiPlan(row, familyNames), error: null }
}
