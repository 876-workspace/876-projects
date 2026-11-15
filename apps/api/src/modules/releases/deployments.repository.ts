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
  executionId: string | null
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
