import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as preferences from '../preferences/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as changeEntries from './change-entries.repository.js'
import * as deployments from './deployments.repository.js'
import { diffBillOfMaterials, type BillDifference } from './release-compare.js'
import * as intelligence from './release-intelligence.repository.js'
import {
  validateReleaseNotes,
  type ReleaseNotesWarning,
  type ValidatorChangeEntry,
} from './release-notes-validator.js'
import * as units from './release-units.repository.js'
import { compareReleaseVersions } from './release-versions.js'
import * as repository from './releases.repository.js'
import {
  RELEASE_NOTE_VIEWS,
  type ReleaseNoteView,
  type ReleaseNotesContextQuery,
  type UpdateReleaseNotesInput,
} from './releases.schemas.js'
import {
  serializeRelease,
  type SerializedRelease,
} from './releases.serializers.js'

export const STORE_TEXT_LIMITS = {
  apple: 4000,
  google: 500,
} as const

const CAPABILITY_ENTITY_KINDS = new Set(['area', 'feature', 'subsystem'])

export type ReleaseNotesSettings = {
  style: 'plain' | 'detailed' | 'technical'
  locales: string[]
  approval: 'none' | 'public' | 'all'
  genericStoreText: string
  lintMode: 'off' | 'warn' | 'block'
}

export type ReleaseNotesContextEntry = {
  id: string
  category: string
  bump: string
  summary: string
  userVisible: boolean
  breaking: boolean
  migration: string | null
  source: string
  commitSha: string | null
  pullRequestUrl: string | null
  issue: {
    id: string
    key: string
    title: string
    summary: string | null
    goal: {
      id: string
      key: string
      name: string
      summary: string | null
    } | null
  } | null
  executionReport: {
    id: string
    title: string
    summary: string
    status: string
    result: string | null
  } | null
  decisions: Array<{ id: string; title: string; status: string }>
  entities: Array<{
    id: string
    key: string
    name: string
    kind: string
    summary: string | null
  }>
}

export type ReleaseNotesCapabilityGroup = {
  entity: {
    id: string
    key: string
    name: string
    kind: string
    summary: string | null
  } | null
  goals: Array<{
    goal: {
      id: string
      key: string
      name: string
      summary: string | null
    } | null
    entries: ReleaseNotesContextEntry[]
  }>
}

export type ReleaseNotesContext = {
  object: 'projects.release-notes-context'
  views: ReleaseNoteView[]
  groupBy: 'capability' | 'flat'
  release: {
    id: string
    projectId: string
    releaseUnitId: string
    unitKey: string
    unitName: string
    version: string
    channel: string
    status: string
    revision: number
    previousReleasedVersion: string | null
    hasSucceededProductionDeployment: boolean
  }
  notesTemplate: string | null
  changeEntries: ReleaseNotesContextEntry[]
  capabilityGroups?: ReleaseNotesCapabilityGroup[]
  why: {
    approvalDecision: {
      id: string
      title: string
      status: string
      bodyMarkdown: string
    } | null
    waiverNote: string | null
  }
  verification: Array<{
    id: string
    name: string
    kind: string
    level: string
    command: string
    status: string
    result: string
    summary: string
    verifiedAt: number | null
  }>
  billOfMaterialsDiff: BillDifference[]
  previousNotes: Record<string, unknown> | null
  settings: ReleaseNotesSettings
}

const NOTES_PREFERENCE_KEYS = [
  'releases.notes.style',
  'releases.notes.locales',
  'releases.notes.approval',
  'releases.notes.genericStoreText',
  'releases.notes.lintMode',
] as const

async function resolveNotesSettings(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<ReleaseNotesSettings>> {
  const resolved = await preferences.resolveForProject(
    organizationId,
    projectId,
    NOTES_PREFERENCE_KEYS
  )
  if (resolved.error !== null) return resolved
  const map = new Map(resolved.data.map((entry) => [entry.key, entry.value]))
  const rawStyle = map.get('releases.notes.style')
  const rawLocales = map.get('releases.notes.locales')
  const rawApproval = map.get('releases.notes.approval')
  const rawGeneric = map.get('releases.notes.genericStoreText')
  const rawLintMode = map.get('releases.notes.lintMode')

  return {
    data: {
      style:
        rawStyle === 'detailed' ||
        rawStyle === 'technical' ||
        rawStyle === 'plain'
          ? rawStyle
          : 'plain',
      locales:
        Array.isArray(rawLocales) &&
        rawLocales.length > 0 &&
        rawLocales.every((v): v is string => typeof v === 'string')
          ? rawLocales
          : ['en'],
      approval:
        rawApproval === 'public' ||
        rawApproval === 'all' ||
        rawApproval === 'none'
          ? rawApproval
          : 'none',
      genericStoreText:
        typeof rawGeneric === 'string' && rawGeneric.trim()
          ? rawGeneric.trim()
          : 'Bug fixes and improvements.',
      lintMode:
        rawLintMode === 'off' ||
        rawLintMode === 'block' ||
        rawLintMode === 'warn'
          ? rawLintMode
          : 'warn',
    },
    error: null,
  }
}

async function resolveScope(
  organizationId: string,
  projectId: string,
  releaseId: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const release = await repository.retrieveRelease(
    tenant.id,
    project.id,
    releaseId
  )
  if (!release)
    return {
      data: null,
      error: getError('projects/release-not-found', {
        params: { release: releaseId },
      }),
    }
  return { data: { tenant, project, release }, error: null }
}

function buildCapabilityGroups(
  entries: readonly ReleaseNotesContextEntry[]
): ReleaseNotesCapabilityGroup[] {
  type GoalBucket = {
    goal: {
      id: string
      key: string
      name: string
      summary: string | null
    } | null
    entries: ReleaseNotesContextEntry[]
  }
  const byEntity = new Map<
    string,
    {
      entity: ReleaseNotesCapabilityGroup['entity']
      goals: Map<string, GoalBucket>
    }
  >()

  for (const entry of entries) {
    const capabilityEntity =
      entry.entities.find((e) => CAPABILITY_ENTITY_KINDS.has(e.kind)) ??
      entry.entities[0] ??
      null
    const entityKey = capabilityEntity ? capabilityEntity.id : '__unassigned__'
    let entityBucket = byEntity.get(entityKey)
    if (!entityBucket) {
      entityBucket = {
        entity: capabilityEntity
          ? {
              id: capabilityEntity.id,
              key: capabilityEntity.key,
              name: capabilityEntity.name,
              kind: capabilityEntity.kind,
              summary: capabilityEntity.summary,
            }
          : null,
        goals: new Map(),
      }
      byEntity.set(entityKey, entityBucket)
    }

    const goal = entry.issue?.goal ?? null
    const goalKey = goal ? goal.id : '__none__'
    let goalBucket = entityBucket.goals.get(goalKey)
    if (!goalBucket) {
      goalBucket = { goal, entries: [] }
      entityBucket.goals.set(goalKey, goalBucket)
    }
    goalBucket.entries.push(entry)
  }

  return [...byEntity.values()]
    .sort((a, b) => {
      if (!a.entity && b.entity) return 1
      if (a.entity && !b.entity) return -1
      if (!a.entity || !b.entity) return 0
      return a.entity.key.localeCompare(b.entity.key)
    })
    .map((bucket) => ({
      entity: bucket.entity,
      goals: [...bucket.goals.values()].sort((a, b) => {
        if (!a.goal && b.goal) return 1
        if (a.goal && !b.goal) return -1
        if (!a.goal || !b.goal) return 0
        return a.goal.key.localeCompare(b.goal.key)
      }),
    }))
}

export async function getNotesContext(
  organizationId: string,
  projectId: string,
  releaseId: string,
  query: ReleaseNotesContextQuery = {}
): Promise<ServiceResult<ReleaseNotesContext>> {
  const scope = await resolveScope(organizationId, projectId, releaseId)
  if (scope.error) return scope
  const { tenant, project, release } = scope.data

  const [unit, entries, releaseDeployments, releasedHistory, resolvedSettings] =
    await Promise.all([
      units.retrieveUnitById(tenant.id, release.releaseUnitId),
      changeEntries.listForRelease(tenant.id, release.id),
      deployments.listForRelease(tenant.id, release.id),
      intelligence.listReleasedOfUnitForNotes(tenant.id, release.releaseUnitId),
      resolveNotesSettings(organizationId, project.id),
    ])
  if (resolvedSettings.error !== null) return resolvedSettings
  const settings = resolvedSettings.data

  const unitName =
    (unit
      ? await intelligence.retrieveUnitName(tenant.id, unit.softwareEntityId)
      : null) ??
    unit?.packageName ??
    unit?.tagPrefix ??
    release.name

  const previousReleased =
    releasedHistory
      .filter(
        (candidate) =>
          candidate.id !== release.id &&
          compareReleaseVersions(candidate.version, release.version) < 0
      )
      .sort((a, b) => compareReleaseVersions(b.version, a.version))[0] ?? null

  const issueIds = entries
    .map((e) => e.issueId)
    .filter((id): id is string => Boolean(id))
  const executionIds = entries
    .map((e) => e.executionId)
    .filter((id): id is string => Boolean(id))
  const deploymentVerificationIds = releaseDeployments
    .map((d) => d.verificationId)
    .filter((id): id is string => Boolean(id))

  const relations = await intelligence.retrieveNotesContextRelations(
    tenant.id,
    {
      projectId: project.id,
      releaseId: release.id,
      commitSha: release.commitSha,
      issueIds,
      executionIds,
      deploymentVerificationIds,
    }
  )

  const issueById = new Map(relations.issues.map((i) => [i.id, i]))
  const reportByExecId = new Map<
    string,
    (typeof relations.directReports)[number]
  >()
  for (const report of relations.directReports) {
    if (!reportByExecId.has(report.executionId)) {
      reportByExecId.set(report.executionId, report)
    }
  }
  const reportByIssueId = new Map<
    string,
    (typeof relations.directReports)[number]
  >()
  for (const exec of relations.issueExecutions) {
    if (
      exec.assignedIssueId &&
      !reportByIssueId.has(exec.assignedIssueId) &&
      exec.reports[0]
    ) {
      reportByIssueId.set(exec.assignedIssueId, {
        ...exec.reports[0],
        executionId: '',
      })
    }
  }

  const decisionsByIssueId = new Map<
    string,
    Array<{ id: string; title: string; status: string }>
  >()
  let refApprovalDecision: ReleaseNotesContext['why']['approvalDecision'] = null
  for (const ref of relations.decisionRefs) {
    if (ref.targetType === 'issue') {
      const list = decisionsByIssueId.get(ref.targetId) ?? []
      if (!list.some((d) => d.id === ref.decision.id)) {
        list.push({
          id: ref.decision.id,
          title: ref.decision.title,
          status: ref.decision.status,
        })
      }
      decisionsByIssueId.set(ref.targetId, list)
    } else if (
      ref.targetType === 'release' &&
      !refApprovalDecision &&
      (ref.relation === 'approves' || ref.relation === 'governs')
    ) {
      refApprovalDecision = ref.decision
    }
  }

  const entitiesByIssueId = new Map<
    string,
    ReleaseNotesContextEntry['entities']
  >()
  for (const link of relations.entityLinks) {
    const list = entitiesByIssueId.get(link.subjectId) ?? []
    if (!list.some((e) => e.id === link.entity.id)) {
      list.push({
        id: link.entity.id,
        key: link.entity.key,
        name: link.entity.name,
        kind: link.entity.kind,
        summary: link.entity.summary,
      })
    }
    entitiesByIssueId.set(link.subjectId, list)
  }

  let eventDecisionId: string | null = null
  let waiverNote: string | null = null
  for (const row of relations.releaseActivity) {
    const meta = row.metadata as {
      releaseId?: unknown
      decisionId?: unknown
      waiverNote?: unknown
    } | null
    if (!meta || meta.releaseId !== release.id) continue
    if (!eventDecisionId && typeof meta.decisionId === 'string') {
      eventDecisionId = meta.decisionId
    }
    if (
      !waiverNote &&
      typeof meta.waiverNote === 'string' &&
      meta.waiverNote.trim()
    ) {
      waiverNote = meta.waiverNote
    }
  }
  const approvalDecision =
    (eventDecisionId
      ? (relations.eventDecisions.find((d) => d.id === eventDecisionId) ?? null)
      : null) ?? refApprovalDecision

  const contextEntries: ReleaseNotesContextEntry[] = entries.map((entry) => {
    const linkedIssue = entry.issueId
      ? (issueById.get(entry.issueId) ?? null)
      : null
    const report =
      (entry.executionId ? reportByExecId.get(entry.executionId) : undefined) ??
      (entry.issueId ? reportByIssueId.get(entry.issueId) : undefined) ??
      null
    return {
      id: entry.id,
      category: entry.category,
      bump: entry.bump,
      summary: entry.summary,
      userVisible: entry.userVisible,
      breaking: entry.breaking,
      migration: entry.migration,
      source: entry.source,
      commitSha: entry.commitSha,
      pullRequestUrl: entry.pullRequestUrl,
      issue: linkedIssue
        ? {
            id: linkedIssue.id,
            key: linkedIssue.identifier,
            title: linkedIssue.title,
            summary: linkedIssue.summary,
            goal: linkedIssue.goal
              ? {
                  id: linkedIssue.goal.id,
                  key: linkedIssue.goal.key,
                  name: linkedIssue.goal.name,
                  summary: linkedIssue.goal.summary,
                }
              : null,
          }
        : null,
      executionReport: report
        ? {
            id: report.id,
            title: report.title,
            summary: report.summary,
            status: report.status,
            result: report.result,
          }
        : null,
      decisions: entry.issueId
        ? (decisionsByIssueId.get(entry.issueId) ?? [])
        : [],
      entities: entry.issueId
        ? (entitiesByIssueId.get(entry.issueId) ?? [])
        : [],
    }
  })

  const effectiveGroupBy: 'capability' | 'flat' =
    query.groupBy ?? (release.version === '0.1.0' ? 'capability' : 'flat')

  const hasSucceededProductionDeployment = releaseDeployments.some(
    (d) => d.environment === 'production' && d.status === 'succeeded'
  )

  return {
    data: {
      object: 'projects.release-notes-context',
      views: query.views ?? [...RELEASE_NOTE_VIEWS],
      groupBy: effectiveGroupBy,
      release: {
        id: release.id,
        projectId: release.projectId,
        releaseUnitId: release.releaseUnitId,
        unitKey: unit?.tagPrefix ?? release.releaseUnitId,
        unitName,
        version: release.version,
        channel: release.channel,
        status: release.status,
        revision: release.revision,
        previousReleasedVersion: previousReleased?.version ?? null,
        hasSucceededProductionDeployment,
      },
      notesTemplate: unit?.notesTemplate ?? null,
      changeEntries: contextEntries,
      ...(effectiveGroupBy === 'capability'
        ? { capabilityGroups: buildCapabilityGroups(contextEntries) }
        : {}),
      why: {
        approvalDecision: approvalDecision
          ? {
              id: approvalDecision.id,
              title: approvalDecision.title,
              status: approvalDecision.status,
              bodyMarkdown: approvalDecision.bodyMarkdown,
            }
          : null,
        waiverNote,
      },
      verification: relations.verifications.map((v) => ({
        id: v.id,
        name: v.name,
        kind: v.kind,
        level: v.level,
        command: v.command,
        status: v.status,
        result: v.status,
        summary: v.summary,
        verifiedAt:
          v.verifiedAt !== null ? fromDbUnixSeconds(v.verifiedAt) : null,
      })),
      billOfMaterialsDiff: diffBillOfMaterials(
        previousReleased?.billOfMaterials ?? null,
        release.billOfMaterials
      ),
      previousNotes:
        (previousReleased?.notes as Record<string, unknown> | null) ?? null,
      settings,
    },
    error: null,
  }
}

function normalizeTextView(
  view: string,
  incoming: Record<string, unknown>,
  existingView: Record<string, unknown> | null
): Record<string, unknown> {
  const next: Record<string, unknown> = {
    ...(existingView ?? {}),
    ...incoming,
    state: 'draft',
  }
  delete next.approvedBy
  delete next.approvedAt
  if (
    typeof incoming.body === 'string' &&
    view === 'public' &&
    !incoming.headline
  ) {
    const headingMatch = incoming.body.match(/^\s*#\s+(.+)$/m)
    if (headingMatch?.[1]?.trim()) {
      next.headline = headingMatch[1].trim()
    }
  }
  return next
}

function validateStoreCharacterLimits(store: Record<string, unknown>) {
  const checks: Array<{
    key: 'apple' | 'google'
    name: string
    limit: number
  }> = [
    { key: 'apple', name: 'Apple', limit: STORE_TEXT_LIMITS.apple },
    { key: 'google', name: 'Google', limit: STORE_TEXT_LIMITS.google },
  ]
  for (const { key, name, limit } of checks) {
    const map = store[key]
    if (!map || typeof map !== 'object') continue
    for (const [locale, value] of Object.entries(
      map as Record<string, unknown>
    )) {
      if (typeof value !== 'string') continue
      if (value.length > limit) {
        return getError('projects/store-text-too-long', {
          params: {
            store: name,
            locale,
            length: value.length,
            limit,
          },
        })
      }
    }
  }
  return null
}

export async function updateNotes(
  organizationId: string,
  projectId: string,
  releaseId: string,
  input: UpdateReleaseNotesInput,
  actor: ProjectActor
): Promise<
  ServiceResult<SerializedRelease & { warnings: ReleaseNotesWarning[] }>
> {
  const scope = await resolveScope(organizationId, projectId, releaseId)
  if (scope.error) return scope
  const { tenant, project, release } = scope.data

  if (release.status === 'released' || release.status === 'withdrawn') {
    return {
      data: null,
      error: getError('projects/release-immutable', {
        params: { version: release.version },
      }),
    }
  }
  if (release.revision !== input.expectedRevision) {
    return { data: null, error: getError('projects/release-revision-conflict') }
  }

  const [entries, releaseDeployments, resolvedSettings, nonPublicKeys, unit] =
    await Promise.all([
      changeEntries.listForRelease(tenant.id, release.id),
      deployments.listForRelease(tenant.id, release.id),
      resolveNotesSettings(organizationId, project.id),
      intelligence.listNonPublicEntityKeys(tenant.id),
      units.retrieveUnitById(tenant.id, release.releaseUnitId),
    ])
  if (resolvedSettings.error !== null) return resolvedSettings
  const settings = resolvedSettings.data

  const wantsGeneric =
    input.genericStoreText ??
    (input.notes.store && typeof input.notes.store.generic === 'boolean'
      ? input.notes.store.generic
      : undefined)

  if (wantsGeneric === true && entries.some((e) => e.userVisible)) {
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Cannot use generic store text when the release has user-visible change entries.',
      }),
    }
  }

  const existingNotes =
    release.notes && typeof release.notes === 'object'
      ? (release.notes as Record<string, unknown>)
      : {}
  const nextNotes: Record<string, unknown> = { ...existingNotes }
  const touchedNotes: Record<string, unknown> = {}

  for (const view of ['changelog', 'internal', 'public', 'upgrade'] as const) {
    const incoming = input.notes[view]
    if (!incoming) continue
    const existingView =
      existingNotes[view] && typeof existingNotes[view] === 'object'
        ? (existingNotes[view] as Record<string, unknown>)
        : null
    const normalized = normalizeTextView(
      view,
      incoming as Record<string, unknown>,
      existingView
    )
    nextNotes[view] = normalized
    touchedNotes[view] = normalized
  }

  if (input.notes.store !== undefined || wantsGeneric !== undefined) {
    const existingStore =
      existingNotes.store && typeof existingNotes.store === 'object'
        ? (existingNotes.store as Record<string, unknown>)
        : {}
    const incomingStore = (input.notes.store ?? {}) as Record<string, unknown>
    const nextStore: Record<string, unknown> = {
      ...existingStore,
      ...incomingStore,
      state: 'draft',
    }
    delete nextStore.approvedBy
    delete nextStore.approvedAt
    if (
      incomingStore.apple &&
      existingStore.apple &&
      typeof existingStore.apple === 'object'
    ) {
      nextStore.apple = {
        ...(existingStore.apple as Record<string, unknown>),
        ...(incomingStore.apple as Record<string, unknown>),
      }
    }
    if (
      incomingStore.google &&
      existingStore.google &&
      typeof existingStore.google === 'object'
    ) {
      nextStore.google = {
        ...(existingStore.google as Record<string, unknown>),
        ...(incomingStore.google as Record<string, unknown>),
      }
    }
    if (wantsGeneric !== undefined) {
      nextStore.generic = wantsGeneric
      if (wantsGeneric && !nextStore.apple && !nextStore.google) {
        const genericLine = settings.genericStoreText
        const localized = Object.fromEntries(
          settings.locales.map((locale) => [locale, genericLine])
        )
        nextStore.apple = localized
        nextStore.google = localized
      }
    }

    const lengthError = validateStoreCharacterLimits(nextStore)
    if (lengthError) return { data: null, error: lengthError }

    nextNotes.store = nextStore
    touchedNotes.store = nextStore
  }

  const issueIds = entries
    .map((e) => e.issueId)
    .filter((id): id is string => Boolean(id))
  const relations =
    issueIds.length > 0
      ? await intelligence.retrieveNotesContextRelations(tenant.id, {
          projectId: project.id,
          releaseId: release.id,
          commitSha: release.commitSha,
          issueIds,
          executionIds: [],
          deploymentVerificationIds: [],
        })
      : null
  const issueById = new Map((relations?.issues ?? []).map((i) => [i.id, i]))

  const validatorEntries: ValidatorChangeEntry[] = entries.map((e) => {
    const issue = e.issueId ? issueById.get(e.issueId) : undefined
    return {
      id: e.id,
      summary: e.summary,
      category: e.category,
      userVisible: e.userVisible,
      breaking: e.breaking,
      migration: e.migration,
      issueIdentifier: issue?.identifier ?? null,
      issueTitle: issue?.title ?? null,
      issueSummary: issue?.summary ?? null,
    }
  })

  const unitName =
    (unit
      ? await intelligence.retrieveUnitName(tenant.id, unit.softwareEntityId)
      : null) ??
    unit?.packageName ??
    unit?.tagPrefix ??
    release.name
  const hasSucceededProdDeploy = releaseDeployments.some(
    (d) => d.environment === 'production' && d.status === 'succeeded'
  )

  const warnings =
    settings.lintMode === 'off'
      ? []
      : validateReleaseNotes({
          unitName,
          version: release.version,
          hasSucceededProdDeploy,
          nonPublicEntityKeys: nonPublicKeys,
          entries: validatorEntries,
          notes: touchedNotes,
        })

  if (settings.lintMode === 'block' && warnings.length > 0) {
    return {
      data: null,
      error: getError('projects/release-notes-invalid', {
        params: { n: warnings.length },
        details: { warnings },
      }),
    }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const updated = await repository.updateRelease(
    tenant.id,
    project.id,
    release.id,
    input.expectedRevision,
    { notes: nextNotes as never },
    now,
    actor,
    [
      {
        type: 'notes_updated',
        to: Object.keys(touchedNotes).join(', '),
      },
    ]
  )
  if (!updated) {
    return { data: null, error: getError('projects/release-revision-conflict') }
  }
  return {
    data: { ...serializeRelease(updated), warnings },
    error: null,
  }
}

export async function approveNotes(
  organizationId: string,
  projectId: string,
  releaseId: string,
  view: ReleaseNoteView,
  actor: ProjectActor,
  options: { expectedRevision?: number } = {}
): Promise<ServiceResult<SerializedRelease>> {
  const scope = await resolveScope(organizationId, projectId, releaseId)
  if (scope.error) return scope
  const { tenant, project, release } = scope.data

  if (release.status === 'released' || release.status === 'withdrawn') {
    return {
      data: null,
      error: getError('projects/release-immutable', {
        params: { version: release.version },
      }),
    }
  }

  const expectedRevision = options.expectedRevision ?? release.revision
  if (release.revision !== expectedRevision) {
    return { data: null, error: getError('projects/release-revision-conflict') }
  }

  const existingNotes =
    release.notes && typeof release.notes === 'object'
      ? (release.notes as Record<string, unknown>)
      : {}
  const existingView =
    existingNotes[view] && typeof existingNotes[view] === 'object'
      ? (existingNotes[view] as Record<string, unknown>)
      : {}

  const approvedAt = nowUnixSeconds()
  const approvedBy =
    actor.type === 'user' && actor.id
      ? actor.id
      : actor.id
        ? `${actor.type}:${actor.id}`
        : actor.type

  const nextNotes: Record<string, unknown> = {
    ...existingNotes,
    [view]: {
      ...existingView,
      state: 'approved',
      approvedBy,
      approvedAt,
    },
  }

  const now = toDbUnixSeconds(approvedAt)
  const updated = await repository.updateRelease(
    tenant.id,
    project.id,
    release.id,
    expectedRevision,
    { notes: nextNotes as never },
    now,
    actor,
    [
      {
        type: 'notes_approved',
        to: view,
        metadata: { view, approvedBy },
      },
    ]
  )
  if (!updated) {
    return { data: null, error: getError('projects/release-revision-conflict') }
  }
  return { data: serializeRelease(updated), error: null }
}
