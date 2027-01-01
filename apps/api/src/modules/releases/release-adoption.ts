import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as comments from '../comments/index.js'
import * as issues from '../issues/index.js'
import { resolveForProject } from '../preferences/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as workStructure from '../work-structure/index.js'
import * as deployments from './deployments.repository.js'
import * as repository from './release-intelligence.repository.js'
import * as unitsRepository from './release-units.repository.js'
import { compareReleaseVersions } from './release-versions.js'
import type { ReleaseRow, ReleaseUnitRow } from './releases.serializers.js'

export const ADOPTION_ISSUES_KEY = 'releases.adoptionIssues'
export const ISSUE_STATE_ON_PRODUCTION_KEY = 'releases.issueStateOnProduction'

/** External key of the adoption Issue for one consumer and producer. */
export function adoptionKey(consumerUnitId: string, producerUnitId: string) {
  return `adopt:${consumerUnitId}:${producerUnitId}`
}

type BillEntry = { package?: unknown; version?: unknown }

/** Version of `packageName` in a bill of materials, or null. */
export function billVersion(bill: unknown, packageName: string): string | null {
  if (!Array.isArray(bill)) return null
  const entry = (bill as BillEntry[]).find((e) => e.package === packageName)
  return typeof entry?.version === 'string' ? entry.version : null
}

/** True when the consumer's bill lists the producer at `target` or newer. */
export function hasAdopted(
  bill: unknown,
  packageName: string,
  target: string
): boolean {
  const version = billVersion(bill, packageName)
  return version !== null && compareReleaseVersions(version, target) >= 0
}

type Released = Awaited<ReturnType<typeof repository.listReleasedEntries>>

/** Changelog lines for released versions in (installed, target]; all up to target when nothing is installed. */
export function changelogLines(
  released: Released,
  installed: string | null,
  target: string
): string[] {
  return released
    .filter(
      (release) =>
        compareReleaseVersions(release.version, target) <= 0 &&
        (installed === null ||
          compareReleaseVersions(release.version, installed) > 0)
    )
    .sort((a, b) => compareReleaseVersions(a.version, b.version))
    .flatMap((release) =>
      release.changeEntries
        .filter((entry) => entry.userVisible)
        .map((entry) => `- ${release.version}: ${entry.summary}`)
    )
}

async function completedStateKey(organizationId: string) {
  const states = await workStructure.listWorkflowStates(organizationId)
  if (states.error) return null
  return (
    [...states.data]
      .filter((state) => state.category === 'completed' && !state.archivedAt)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))[0]
      ?.key ?? null
  )
}

/**
 * On a unit's `released` transition: opens or updates one adoption Issue per
 * direct consumer unit, when the organization turned `releases.adoptionIssues`
 * on. Then completes adoption Issues this Release's own bill of materials
 * satisfies. Returns the Issues it created or changed.
 */
export async function onReleased(
  organizationId: string,
  release: ReleaseRow,
  unit: ReleaseUnitRow,
  actor: ProjectActor
): Promise<{ opened: string[]; updated: string[]; completed: string[] }> {
  const result = {
    opened: [] as string[],
    updated: [] as string[],
    completed: [] as string[],
  }
  const settings = await resolveForProject(organizationId, release.projectId, [
    ADOPTION_ISSUES_KEY,
  ])
  // The release stands either way. A failed read opens nothing, and is logged.
  if (settings.data?.[0]?.value !== 'open') return result
  const tenantId = release.tenantId

  result.completed.push(
    ...(await completeAdopted(organizationId, release, unit, actor))
  )

  if (!unit.packageName) return result
  const consumers = await unitsRepository.listConsumerUnits(
    tenantId,
    unit.softwareEntityId
  )
  if (consumers.length === 0) return result
  const released = await repository.listReleasedEntries(tenantId, unit.id)
  const issueActor = { type: actor.type, id: actor.id }

  for (const consumer of consumers) {
    const key = adoptionKey(consumer.id, unit.id)
    const running = await currentVersionOf(tenantId, consumer.id, unit)
    const lines = changelogLines(released, running, release.version)
    const title = `Adopt ${unit.packageName} ${release.version}`
    const existing = await repository.findAdoptionIssue(tenantId, key)
    if (existing) {
      const previous = existing.description?.trim() ?? ''
      const fresh = changelogLines(released, null, release.version).filter(
        (line) => line.startsWith(`- ${release.version}:`)
      )
      const description = [previous, ...fresh].filter(Boolean).join('\n')
      await issues.update(
        organizationId,
        existing.id,
        { title, description },
        { actor: issueActor }
      )
      await repository.setAdoptionTarget(tenantId, key, release.version)
      result.updated.push(existing.id)
      continue
    }
    const created = await issues.create(
      organizationId,
      {
        projectId: consumer.projectId,
        title,
        description: lines.join('\n'),
      },
      { actor: issueActor, createSource: 'api' }
    )
    if (created.error || !created.data) continue
    const now = toDbUnixSeconds(nowUnixSeconds())
    await repository.attachAdoptionKey(
      tenantId,
      created.data.id,
      key,
      now,
      generateId('developmentLink'),
      release.version
    )
    result.opened.push(created.data.id)
  }
  return result
}

async function currentVersionOf(
  tenantId: string,
  consumerUnitId: string,
  producer: ReleaseUnitRow
): Promise<string | null> {
  if (!producer.packageName) return null
  const deployment = await deployments.latestSucceeded(
    tenantId,
    consumerUnitId,
    'production'
  )
  return billVersion(deployment?.release.billOfMaterials, producer.packageName)
}

/**
 * When `release` is a consumer's Release: completes the open adoption Issues
 * of the producers whose package it now lists at the target version or newer.
 */
export async function completeAdopted(
  organizationId: string,
  release: ReleaseRow,
  consumer: ReleaseUnitRow,
  actor: ProjectActor
): Promise<string[]> {
  const tenantId = release.tenantId
  const open = await repository.listAdoptionIssues(
    tenantId,
    `adopt:${consumer.id}:`
  )
  if (open.length === 0) return []
  const stateKey = await completedStateKey(organizationId)
  if (!stateKey) return []
  const completed: string[] = []
  for (const item of open) {
    const producerUnitId = item.key.split(':')[2]
    const producer = producerUnitId
      ? await unitsRepository.retrieveUnitById(tenantId, producerUnitId)
      : null
    if (!producer?.packageName || !item.targetVersion) continue
    if (
      !hasAdopted(
        release.billOfMaterials,
        producer.packageName,
        item.targetVersion
      )
    )
      continue
    await comments.create(
      organizationId,
      item.id,
      { body: `Adopted in ${consumer.tagPrefix} ${release.version}.` },
      { type: actor.type, id: actor.id }
    )
    await issues.update(
      organizationId,
      item.id,
      { status: stateKey },
      { actor: { type: actor.type, id: actor.id } }
    )
    completed.push(item.id)
  }
  return completed
}

/**
 * A succeeded production Deployment moves the Release's completed Issues to
 * the Project's `releases.issueStateOnProduction` state, when one is set.
 */
export async function moveIssuesOnProduction(
  organizationId: string,
  release: ReleaseRow,
  actor: ProjectActor
): Promise<string[]> {
  const settings = await resolveForProject(organizationId, release.projectId, [
    ISSUE_STATE_ON_PRODUCTION_KEY,
  ])
  const target = settings.data?.[0]?.value
  if (typeof target !== 'string' || !target) return []
  const completed = await repository.listCompletedIssuesOfRelease(
    release.tenantId,
    release.id
  )
  const moved: string[] = []
  for (const issue of completed) {
    if (issue.status === target) continue
    const result = await issues.update(
      organizationId,
      issue.id,
      { status: target },
      { actor: { type: actor.type, id: actor.id } }
    )
    if (!result.error) moved.push(issue.id)
  }
  return moved
}
