import { createHash } from 'node:crypto'
import type {
  SoftwareEntityKind,
  SoftwareProfile,
} from '@876/projects/contracts'
import { normalizeRepositoryPath } from '@876/projects/contracts'

import { getError, type ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './docs.resolver.repository.js'
import { DOCS_PROFILE_MAP } from './docs.content-contracts.js'
export { DOCS_PROFILE_MAP } from './docs.content-contracts.js'

/**
 * M11 internal Docs impact resolver. Computes documentation obligations
 * from a change set. Internal only: consumers are docs_context (M12),
 * development_reconcile (M14), post-merge reconciliation (M18), and the
 * shadow corpus evaluation (M19). There is no third Docs MCP tool.
 *
 * Tiering:
 * - Tier 1 (contract): a supplied contract fingerprint differs from the
 *   fingerprint stored on the binding, or a contract appears with no
 *   binding at all. Path changes alone never create Tier 1 obligations,
 *   so refactors stay quiet.
 * - Tier 2 (binding): a changed path falls under an entity binding, or a
 *   feature/behavior flag arrives with no other impact (the PR #865
 *   cross-check). At most one obligation per entity, tier, and impact
 *   kind per run.
 * - Tier 3 (behavioral): caller-supplied behavioral hints mapped through
 *   bindings. Advisory; never gates.
 *
 * Unmapped plain paths produce proposed-stub suggestions without writing.
 * Unmapped contract paths create the minimal proposed stub the Tier 1
 * obligation attaches to (spec section 28). `dryRun` computes everything
 * and persists nothing; shadow callers log the returned summary.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type ImpactContractInput = {
  path: string
  type: string
  fingerprint: string
  source?: string | null
  /**
   * Stable contract identity independent of file location: an OpenAPI
   * operationId, MCP tool name, config key, or exported symbol name.
   * Bindings match on identity before path so moving a file never
   * breaks contract resolution.
   */
  identity?: string | null
}

export type BehavioralHintInput = {
  path: string
  note: string
}

export type ResolveDocsImpactInput = {
  runId?: string | null
  issueId?: string | null
  repositoryId?: string | null
  baseRevision?: string | null
  headRevision?: string | null
  changedPaths: string[]
  /** Observed deletions: bindings resolving to zero files/symbols. */
  deletedPaths?: string[]
  contracts?: ImpactContractInput[]
  behavioralHints?: BehavioralHintInput[]
  newFeature?: boolean
  behaviorChange?: boolean
  applicationEntityId?: string | null
  dryRun?: boolean
}

export type ProposedStub = {
  key: string
  name: string
  kind: SoftwareEntityKind
  profile: SoftwareProfile
  path: string
  entityId: string | null
}

export type ObligationSummary = {
  id: string | null
  entityId: string
  tier: 1 | 2 | 3
  impactKind: string
  reason: string
  created: boolean
}

export type ResolveDocsImpactResult = {
  obligations: ObligationSummary[]
  unmapped: Array<{ path: string; proposedStub: ProposedStub }>
  proposedStubs: ProposedStub[]
  unresolvedFlags: Array<'new-feature' | 'behavior-change'>
  /** Bindings whose source was deleted: zero files/symbols resolve. */
  orphanedBindings: Array<{ entityId: string; locator: string }>
  shadow: {
    wouldCreate: number
    deduped: number
    unmappedPaths: number
    stubsCreated: number
  }
}

function locatorMatches(locator: string, path: string): boolean {
  if (!locator.includes('*')) {
    return path === locator || path.startsWith(`${locator}/`)
  }
  return globMatches(locator, path)
}

/**
 * The identity token a binding carries for Tier 1 matching: symbol names
 * for TypeDoc symbol bindings, and the locator for dedicated contract
 * bindings (operation id, MCP tool name, config key) rather than file
 * paths. Path bindings carry no identity; they resolve by location.
 */
function identityTokensOf(binding: {
  kind: string
  locator: string
  symbolName: string | null
}): string[] {
  if (binding.symbolName) return [binding.symbolName]
  if (binding.kind === 'path') return []
  return [binding.locator]
}

/**
 * Bounded glob support for Tier 2 directory scopes: `*` matches within a
 * segment and `**` matches across segments (`src/api/**` covers
 * `src/api/users/detail.ts`). Patterns are anchored and translation is
 * purely mechanical, so callers cannot smuggle regex behavior.
 */
const globCache = new Map<string, RegExp | null>()

function globMatches(pattern: string, path: string): boolean {
  if (pattern.length > 256 || globCache.size > 256) return false
  let re = globCache.get(pattern)
  if (re === undefined) {
    try {
      let source = ''
      let index = 0
      while (index < pattern.length) {
        if (pattern.startsWith('**/', index)) {
          source += '(?:.*/)?'
          index += 3
        } else if (pattern.startsWith('**', index)) {
          source += '.*'
          index += 2
        } else if (pattern[index] === '*') {
          source += '[^/]*'
          index += 1
        } else {
          source += pattern[index].replace(/[.+?^${}()|[\]\\]/g, '\\$&')
          index += 1
        }
      }
      re = new RegExp(`^${source}$`)
    } catch {
      re = null
    }
    globCache.set(pattern, re)
  }
  return re !== null && re.test(path)
}

function deriveStubKey(path: string): string {
  return (
    `stub-${path}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100) || 'stub-root'
  )
}

function deriveStubName(path: string): string {
  const segments = path.split('/').filter(Boolean)
  const last = segments[segments.length - 1] ?? path
  return last
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function stubKindForPath(path: string): {
  kind: SoftwareEntityKind
  profile: SoftwareProfile
} {
  const top = path.split('/')[0] ?? ''
  if (top === 'apps') return { kind: 'service', profile: 'service-runtime' }
  if (top === 'packages') return { kind: 'module', profile: 'generic' }
  if (top === 'services' || top === 'workers')
    return { kind: 'service', profile: 'service-runtime' }
  return { kind: 'subsystem', profile: 'generic' }
}

export async function resolveDocsImpact(
  organizationId: string,
  projectRef: string,
  input: ResolveDocsImpactInput
): Promise<ServiceResult<ResolveDocsImpactResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const dryRun = input.dryRun === true
  const runId = input.runId ?? ''
  if (!dryRun && !input.runId)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'runId',
        description: 'Persisted impact resolution requires a run id.',
      }),
    }
  const now = BigInt(nowUnixSeconds())
  const sourceRevision = input.headRevision ?? input.baseRevision ?? 'unknown'

  const normalize = (raw: string): string | null => {
    try {
      return normalizeRepositoryPath(raw.trim())
    } catch {
      return null
    }
  }
  const changedPaths: string[] = []
  for (const raw of input.changedPaths) {
    const locator = normalize(raw)
    if (locator === null)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'changedPaths',
          description: `Changed path "${raw}" is not repository-relative.`,
        }),
      }
    changedPaths.push(locator)
  }

  const bindings = await repository.listEntityBindings(
    tenant.id,
    project.id,
    input.repositoryId ?? null
  )
  const pathBindings = bindings.filter((binding) => binding.kind === 'path')
  const matchBinding = (path: string) => {
    let best: (typeof pathBindings)[number] | null = null
    for (const binding of pathBindings) {
      if (!locatorMatches(binding.locator, path)) continue
      if (!best || binding.locator.length > best.locator.length) best = binding
    }
    return best
  }
  // Tier 1 identity preference: operationIds, MCP tool names, config keys
  // and exported symbols match their dedicated binding before any path
  // inference, so contract identity survives file moves. Identity falls
  // back to path matching when no binding carries it.
  const identityBindingList = bindings.filter(
    (binding) => identityTokensOf(binding).length > 0
  )
  const matchIdentity = (identity: string) => {
    let best: (typeof identityBindingList)[number] | null = null
    for (const binding of identityBindingList) {
      if (!identityTokensOf(binding).includes(identity)) continue
      if (!best || binding.locator.length > best.locator.length) best = binding
    }
    return best
  }

  const obligations: ObligationSummary[] = []
  const unmapped: ResolveDocsImpactResult['unmapped'] = []
  const proposedStubs: ProposedStub[] = []
  let deduped = 0

  const entityProfiles = new Map<string, SoftwareProfile>()
  const profileOf = async (entityId: string): Promise<SoftwareProfile> => {
    const cached = entityProfiles.get(entityId)
    if (cached) return cached
    const entity = await software.findEntityById(
      tenant.id,
      project.id,
      entityId
    )
    const profile = (entity?.profile ?? 'generic') as SoftwareProfile
    entityProfiles.set(entityId, profile)
    return profile
  }

  const ensureObligation = async (args: {
    entityId: string
    tier: 1 | 2 | 3
    impactKind: string
    reason: string
    sourceFingerprint?: string | null
    modes?: string[]
    audiences?: string[]
    sectionKeys?: string[]
  }): Promise<void> => {
    const open = await repository.findOpenObligation(
      tenant.id,
      project.id,
      runId,
      args.entityId,
      args.tier,
      args.impactKind
    )
    if (open) {
      deduped += 1
      obligations.push({
        id: open.id,
        entityId: args.entityId,
        tier: args.tier,
        impactKind: args.impactKind,
        reason: open.reason,
        created: false,
      })
      return
    }
    if (dryRun) {
      obligations.push({
        id: null,
        entityId: args.entityId,
        tier: args.tier,
        impactKind: args.impactKind,
        reason: args.reason,
        created: false,
      })
      return
    }
    const profile = await profileOf(args.entityId)
    const defaults = DOCS_PROFILE_MAP[profile] ?? DOCS_PROFILE_MAP.generic
    const created = await repository.createObligation({
      id: generateId('docsObligation'),
      tenantId: tenant.id,
      projectId: project.id,
      runId,
      issueId: input.issueId ?? null,
      entityId: args.entityId,
      pageId: null,
      tier: args.tier,
      impactKind: args.impactKind,
      sectionKeys: args.sectionKeys ?? defaults.sectionKeys,
      modes: args.modes ?? defaults.modes,
      audiences: args.audiences ?? defaults.audiences,
      sourceRevision,
      sourceFingerprint: args.sourceFingerprint ?? null,
      state: 'open',
      reason: args.reason,
      createdAt: now,
      resolvedAt: null,
    })
    obligations.push({
      id: created.id,
      entityId: args.entityId,
      tier: args.tier,
      impactKind: args.impactKind,
      reason: args.reason,
      created: true,
    })
  }

  const stubsByKey = new Map<string, ProposedStub>()
  const suggestStub = (path: string): ProposedStub => {
    const key = deriveStubKey(path)
    const known = stubsByKey.get(key)
    if (known) return known
    const { kind, profile } = stubKindForPath(path)
    const stub: ProposedStub = {
      key,
      name: deriveStubName(path),
      kind,
      profile,
      path,
      entityId: null,
    }
    stubsByKey.set(key, stub)
    return stub
  }
  const noteUnmapped = (path: string): void => {
    if (unmapped.some((entry) => entry.path === path)) return
    unmapped.push({ path, proposedStub: suggestStub(path) })
  }
  const ensureStub = async (path: string): Promise<ProposedStub> => {
    const stub = suggestStub(path)
    if (!proposedStubs.includes(stub)) proposedStubs.push(stub)
    if (!dryRun && !stub.entityId) {
      const found = await software.findEntityByKey(
        tenant.id,
        project.id,
        stub.key
      )
      const entity =
        found ??
        (await software.createEntity({
          id: generateId('softwareEntity'),
          tenantId: tenant.id,
          projectId: project.id,
          key: stub.key,
          name: stub.name,
          aliases: [],
          kind: stub.kind,
          profile: stub.profile,
          summary: `Proposed stub for unmapped source at ${path}. Confirm, rename, or relate through entity review.`,
          lifecycle: 'active',
          docDepth: 'stub',
          reviewState: 'proposed',
          origin: 'seed',
          evidenceSource: 'repository',
          confidence: 'low',
          verificationState: 'inferred',
          parentEntityId: input.applicationEntityId ?? null,
          docPageId: null,
          clientVisible: false,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        }))
      stub.entityId = entity.id
      if (input.repositoryId) {
        const identityKey = createHash('sha256')
          .update(JSON.stringify([input.repositoryId, 'path', path, null]))
          .digest('hex')
        const binding = await software.upsertPathBinding({
          id: generateId('softwareBinding'),
          tenantId: tenant.id,
          repositoryId: input.repositoryId,
          kind: 'path',
          locator: path,
          identityKey,
          symbolName: null,
          symbolKind: null,
          language: null,
          createdAt: now,
        })
        await software.linkBindingToEntity({
          id: generateId('softwareBindingLink'),
          tenantId: tenant.id,
          projectId: project.id,
          bindingId: binding.id,
          ownerType: 'software-entity',
          ownerId: entity.id,
          role: 'implementation',
          label: 'root:stub',
          rangeStart: null,
          rangeEnd: null,
          evidenceSource: 'repository',
          confidence: 'low',
          verificationState: 'inferred',
          observedRevision: null,
          observedContentHash: null,
          freshness: 'unverified',
          createdAt: now,
          updatedAt: now,
        })
      }
      entityProfiles.set(entity.id, stub.profile)
      stub.entityId = entity.id
    }
    return stub
  }

  // Tier 1: contract fingerprint comparison. Stored fingerprints move only
  // when Docs refresh (M13/M18); the resolver never rewrites them.
  for (const contract of input.contracts ?? []) {
    const locator = normalize(contract.path)
    if (locator === null)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'contracts.path',
          description: `Contract path "${contract.path}" is not repository-relative.`,
        }),
      }
    const identityMatch =
      contract.identity != null && contract.identity.trim() !== ''
        ? matchIdentity(contract.identity)
        : null
    const match = identityMatch ?? matchBinding(locator)
    if (!match) {
      const stub = await ensureStub(locator)
      if (stub.entityId) {
        await ensureObligation({
          entityId: stub.entityId,
          tier: 1,
          impactKind: 'contract-added',
          reason: `New ${contract.type} contract at ${locator} has no Docs reference.`,
          sourceFingerprint: contract.fingerprint,
          modes: ['reference'],
          sectionKeys: ['reference'],
        })
      } else {
        unmapped.push({ path: locator, proposedStub: stub })
      }
      continue
    }
    if (
      match.contractFingerprint !== null &&
      match.fingerprintType === contract.type &&
      match.contractFingerprint !== contract.fingerprint
    ) {
      await ensureObligation({
        entityId: match.entityId,
        tier: 1,
        impactKind: 'contract-changed',
        reason: `The ${contract.type} contract at ${locator}${
          identityMatch ? ` (identity ${contract.identity})` : ''
        } moved (stored ${match.contractFingerprint} vs observed ${contract.fingerprint}).`,
        sourceFingerprint: contract.fingerprint,
        modes: ['reference'],
        sectionKeys: ['reference'],
      })
    }
  }

  // Tier 2: changed paths under entity bindings. One obligation per entity
  // per run no matter how many paths changed (refactor guard).
  const tier2Entities = new Map<string, string[]>()
  for (const path of changedPaths) {
    const match = matchBinding(path)
    if (!match) {
      noteUnmapped(path)
      continue
    }
    const list = tier2Entities.get(match.entityId) ?? []
    list.push(path)
    tier2Entities.set(match.entityId, list)
  }
  for (const [entityId, paths] of tier2Entities) {
    await ensureObligation({
      entityId,
      tier: 2,
      impactKind: 'binding-changed',
      reason:
        paths.length === 1
          ? `Bound source changed at ${paths[0]}; review the entity Docs.`
          : `${paths.length} bound source paths changed; review the entity Docs.`,
    })
  }

  // Observed deletions are bindings resolving to zero files or symbols.
  // The entity keeps its binding-changed review, and the binding itself
  // gains an orphaned obligation to retarget or remove with the deleted
  // path as explicit evidence.
  const orphanedBindings: ResolveDocsImpactResult['orphanedBindings'] = []
  const orphanedEntities: { entityId: string; locators: string[] }[] = []
  for (const rawPath of input.deletedPaths ?? []) {
    const locator = normalize(rawPath)
    if (locator === null)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'deletedPaths',
          description: `Deleted path "${rawPath}" is not repository-relative.`,
        }),
      }
    // A deleted member of a directory/glob does not prove that the binding
    // resolves to zero targets. Only exact deleted paths establish that fact.
    for (const match of pathBindings.filter(
      (binding) => binding.locator === locator
    )) {
      const existing = orphanedEntities.find(
        (entry) => entry.entityId === match.entityId
      )
      if (existing) {
        if (!existing.locators.includes(match.locator))
          existing.locators.push(match.locator)
        continue
      }
      orphanedEntities.push({
        entityId: match.entityId,
        locators: [match.locator],
      })
    }
  }
  for (const { entityId, locators } of orphanedEntities) {
    orphanedBindings.push(...locators.map((locator) => ({ entityId, locator })))
    await ensureObligation({
      entityId,
      tier: 2,
      impactKind: 'binding-orphaned',
      reason: `The binding at ${locators.join(', ')} resolved to zero files or symbols; retarget or remove it.`,
    })
  }

  // Tier 3: caller-supplied behavioral hints. Advisory only.
  for (const hint of input.behavioralHints ?? []) {
    const locator = normalize(hint.path)
    if (locator === null)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'behavioralHints.path',
          description: `Hint path "${hint.path}" is not repository-relative.`,
        }),
      }
    const match = matchBinding(locator)
    if (!match) {
      noteUnmapped(locator)
      continue
    }
    await ensureObligation({
      entityId: match.entityId,
      tier: 3,
      impactKind: 'behavioral-hint',
      reason: `Advisory behavioral hint at ${locator}: ${hint.note}`,
    })
  }

  // PR #865 cross-check: feature or behavior flags with no other impact
  // require explicit attestation; silence is not a resolution.
  const unresolvedFlags: Array<'new-feature' | 'behavior-change'> = []
  if (
    (input.newFeature === true || input.behaviorChange === true) &&
    obligations.length === 0
  ) {
    if (input.newFeature === true) unresolvedFlags.push('new-feature')
    if (input.behaviorChange === true) unresolvedFlags.push('behavior-change')
    if (input.applicationEntityId) {
      await ensureObligation({
        entityId: input.applicationEntityId,
        tier: 2,
        impactKind: 'unattributed-change',
        reason: `Run claims ${unresolvedFlags.join(' and ')} but no Docs impact resolved; attest reviewed-no-change or scope the change.`,
        modes: ['overview'],
        sectionKeys: ['overview'],
      })
    }
  }

  const shadow = {
    wouldCreate: obligations.filter((o) => o.id === null).length,
    deduped,
    unmappedPaths: unmapped.length,
    stubsCreated: proposedStubs.filter((s) => s.entityId !== null).length,
  }
  return {
    data: {
      obligations,
      unmapped,
      proposedStubs,
      unresolvedFlags,
      orphanedBindings,
      shadow,
    },
    error: null,
  }
}
