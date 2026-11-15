import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import type { ProjectActor } from '../projects/project-activity.js'
import { recordReleaseEvents } from './releases.activity.js'
import type { RecordDeploymentInput } from './releases.schemas.js'
import type { DeploymentRow, ReleaseRow } from './releases.serializers.js'

export async function createDeployment(
  tenantId: string,
  release: Pick<ReleaseRow, 'id' | 'projectId' | 'version'>,
  input: RecordDeploymentInput,
  now: bigint,
  startedAt: bigint,
  finishedAt: bigint | null,
  actor: ProjectActor,
  executionId: string | null,
  freezeOverrideReason?: string
): Promise<DeploymentRow> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.deployment.create({
      data: {
        id: generateId('deployment'),
        tenantId,
        releaseId: release.id,
        environment: input.environment,
        edition: input.edition,
        provider: input.provider,
        providerDeployId: input.providerDeployId ?? null,
        url: input.url ?? null,
        status: input.status,
        actorUserId: actor.type === 'user' ? actor.id : null,
        actorExecutionId: executionId,
        replacesDeploymentId: input.replacesDeploymentId ?? null,
        startedAt,
        finishedAt,
        verificationId: input.verificationId ?? null,
        createdAt: now,
        updatedAt: now,
      },
    })
    if (input.replacesDeploymentId && input.status === 'succeeded')
      await tx.deployment.updateMany({
        where: { id: input.replacesDeploymentId, tenantId },
        data: { status: 'rolled-back', updatedAt: now },
      })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId: release.projectId,
      releaseId: release.id,
      actor,
      createdAt: now,
      events: [
        {
          type: 'deployment_recorded',
          to: `${input.environment}:${input.status}`,
          metadata: { deploymentId: row.id, version: release.version },
        },
      ],
    })
    if (freezeOverrideReason)
      await recordReleaseEvents(tx, {
        tenantId,
        projectId: release.projectId,
        releaseId: release.id,
        actor,
        createdAt: now,
        events: [
          {
            type: 'deploy_freeze_overridden',
            to: freezeOverrideReason,
            metadata: { deploymentId: row.id, version: release.version },
          },
        ],
      })
    return row as DeploymentRow
  })
}

/** The latest succeeded deployment of any Release of the unit in an environment. */
export async function latestSucceeded(
  tenantId: string,
  releaseUnitId: string,
  environment: string,
  edition?: string
) {
  return prisma.deployment.findFirst({
    where: {
      tenantId,
      environment,
      status: 'succeeded',
      ...(edition ? { edition } : {}),
      release: { releaseUnitId },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    include: {
      release: {
        select: { id: true, version: true, billOfMaterials: true },
      },
    },
  })
}

export async function listForRelease(
  tenantId: string,
  releaseId: string
): Promise<DeploymentRow[]> {
  return (await prisma.deployment.findMany({
    where: { tenantId, releaseId },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: 200,
  })) as DeploymentRow[]
}

export async function retrieveDeployment(tenantId: string, deploymentId: string) {
  return prisma.deployment.findFirst({
    where: { id: deploymentId, tenantId },
    include: {
      release: {
        select: {
          id: true,
          projectId: true,
          version: true,
          releaseUnitId: true,
          status: true,
        },
      },
    },
  })
}

export async function updateDeployment(
  tenantId: string,
  deployment: {
    id: string
    releaseId: string
    environment: string
    replacesDeploymentId: string | null
  },
  release: { projectId: string; version: string },
  data: {
    status?: string
    providerDeployId?: string | null
    url?: string | null
    verificationId?: string | null
    finishedAt?: bigint | null
  },
  now: bigint,
  actor: ProjectActor,
  reason?: string
): Promise<DeploymentRow> {
  return prisma.$transaction(async (tx) => {
    const row = await tx.deployment.update({
      where: { id: deployment.id },
      data: { ...data, updatedAt: now },
    })
    if (data.status === 'succeeded' && deployment.replacesDeploymentId)
      await tx.deployment.updateMany({
        where: { id: deployment.replacesDeploymentId, tenantId },
        data: { status: 'rolled-back', updatedAt: now },
      })
    await recordReleaseEvents(tx, {
      tenantId,
      projectId: release.projectId,
      releaseId: deployment.releaseId,
      actor,
      createdAt: now,
      events: [
        {
          type: 'deployment_recorded',
          to: `${deployment.environment}:${row.status}`,
          metadata: {
            deploymentId: row.id,
            version: release.version,
            ...(reason ? { reason: reason.slice(0, 500) } : {}),
          },
        },
      ],
    })
    return row as DeploymentRow
  })
}

/** Succeeded deployments of a unit in an environment, newest first (rollback targets). */
export async function listSucceededForUnit(
  tenantId: string,
  releaseUnitId: string,
  environment: string,
  edition?: string
) {
  return prisma.deployment.findMany({
    where: {
      tenantId,
      environment,
      status: 'succeeded',
      ...(edition ? { edition } : {}),
      release: { releaseUnitId },
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: 200,
    include: { release: { select: { id: true, version: true, status: true } } },
  })
}

const CURRENT_SCAN_LIMIT = 2000

/** Latest succeeded deployment per unit, environment and edition across the organization. */
export async function listCurrentForTenant(
  tenantId: string,
  filter: { environment?: string; edition?: string }
) {
  const rows = await prisma.deployment.findMany({
    where: {
      tenantId,
      status: 'succeeded',
      ...(filter.environment ? { environment: filter.environment } : {}),
      ...(filter.edition ? { edition: filter.edition } : {}),
    },
    orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
    take: CURRENT_SCAN_LIMIT,
    include: {
      release: {
        select: {
          id: true,
          projectId: true,
          version: true,
          releaseUnitId: true,
          releaseUnit: { select: { tagPrefix: true, packageName: true } },
        },
      },
    },
  })
  const seen = new Set<string>()
  return rows.filter((row) => {
    const key = `${row.release.releaseUnitId}:${row.environment}:${row.edition}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
