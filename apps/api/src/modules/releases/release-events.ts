import { generateId } from '../../platform/ids.js'
import { canSharePublicly } from '../tenants/public-sharing.service.js'
import * as tenants from '../tenants/index.js'
import { enqueueWebhookDeliveries } from '../webhooks/index.js'

export type ReleaseWebhookEventType =
  | 'release.published'
  | 'release.breaking_published'
  | 'deployment.succeeded'
  | 'deployment.failed'
  | 'deployment.rolled_back'

export type ReleaseWebhookPayload = {
  organizationId: string
  projectId: string
  releaseUnitId: string
  releaseId: string
  deploymentId: string | null
  unitKey: string
  version: string
  environment: string | null
  edition: string | null
  url: string
  time: number
}

const DEPLOYMENT_STATUS_TO_EVENT: Record<
  string,
  Extract<
    ReleaseWebhookEventType,
    'deployment.succeeded' | 'deployment.failed' | 'deployment.rolled_back'
  >
> = {
  succeeded: 'deployment.succeeded',
  failed: 'deployment.failed',
  'rolled-back': 'deployment.rolled_back',
}

async function resolveEventUrl(input: {
  tenantId: string
  organizationId: string
  projectId: string
  releaseId: string
  unitKey: string
  publicChangelog?: boolean
  deploymentUrl?: string | null
}): Promise<string> {
  if (input.deploymentUrl) return input.deploymentUrl
  if (input.publicChangelog && await canSharePublicly(input.tenantId, input.projectId).catch(() => false)) {
    const slug = await tenants
      .resolveOrganizationSlug(input.organizationId)
      .catch(() => null)
    if (slug) {
      return `/changelog/${encodeURIComponent(slug)}/${encodeURIComponent(input.unitKey)}`
    }
  }
  return `/projects/${encodeURIComponent(input.projectId)}/releases/${encodeURIComponent(input.releaseId)}`
}

export async function emitReleasePublishedEvents(input: {
  organizationId: string
  tenantId: string
  projectId: string
  release: { id: string; version: string }
  unit: { id: string; tagPrefix: string; publicChangelog?: boolean }
  hasBreakingChanges: boolean
  time: number
}): Promise<number> {
  const url = await resolveEventUrl({
    tenantId: input.tenantId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    releaseId: input.release.id,
    unitKey: input.unit.tagPrefix,
    publicChangelog: input.unit.publicChangelog,
  })
  const payload: ReleaseWebhookPayload = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    releaseUnitId: input.unit.id,
    releaseId: input.release.id,
    deploymentId: null,
    unitKey: input.unit.tagPrefix,
    version: input.release.version,
    environment: null,
    edition: null,
    url,
    time: input.time,
  }

  let total = await enqueueWebhookDeliveries({
    id: generateId('activityEvent'),
    tenantId: input.tenantId,
    type: 'release.published',
    subjectType: 'release',
    subjectId: input.release.id,
    payload,
    createdAt: input.time,
  })

  if (input.hasBreakingChanges) {
    total += await enqueueWebhookDeliveries({
      id: generateId('activityEvent'),
      tenantId: input.tenantId,
      type: 'release.breaking_published',
      subjectType: 'release',
      subjectId: input.release.id,
      payload,
      createdAt: input.time,
    })
  }

  return total
}

export async function emitDeploymentStatusEvent(input: {
  organizationId: string
  tenantId: string
  projectId: string
  deployment: {
    id: string
    releaseId: string
    environment: string
    edition: string
    status: string
    url: string | null
  }
  release: { id: string; version: string; releaseUnitId: string }
  unit: { tagPrefix: string; publicChangelog?: boolean } | null
  previousStatus: string
  time: number
}): Promise<number> {
  if (input.previousStatus === input.deployment.status) return 0
  const eventType = DEPLOYMENT_STATUS_TO_EVENT[input.deployment.status]
  if (!eventType) return 0

  const unitKey = input.unit?.tagPrefix ?? input.release.releaseUnitId
  const url = await resolveEventUrl({
    tenantId: input.tenantId,
    organizationId: input.organizationId,
    projectId: input.projectId,
    releaseId: input.release.id,
    unitKey,
    publicChangelog: input.unit?.publicChangelog,
    deploymentUrl: input.deployment.url,
  })
  const payload: ReleaseWebhookPayload = {
    organizationId: input.organizationId,
    projectId: input.projectId,
    releaseUnitId: input.release.releaseUnitId,
    releaseId: input.release.id,
    deploymentId: input.deployment.id,
    unitKey,
    version: input.release.version,
    environment: input.deployment.environment,
    edition: input.deployment.edition,
    url,
    time: input.time,
  }

  return enqueueWebhookDeliveries({
    id: generateId('activityEvent'),
    tenantId: input.tenantId,
    type: eventType,
    subjectType: 'deployment',
    subjectId: input.deployment.id,
    payload,
    createdAt: input.time,
  })
}
