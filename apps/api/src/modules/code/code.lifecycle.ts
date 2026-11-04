import { nowUnixSeconds } from '../../platform/timestamps.js'
import { rewriteGitHubLinkUrls } from '../development-links/index.js'
import { notifyIntegrationDisconnected } from './code.notifications.js'
import * as repository from './code.repository.js'
import type {
  StoredInstallationEvent,
  StoredInstallationRepositories,
  StoredRepositoryEvent,
} from './code.events.js'

const FULL_NAME = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/

type NamedConnection = {
  tenantId: string
  repositoryId: string
  fullName: string
}

/**
 * Applies an observed repository name. Stored link URLs are rewritten first and
 * the connection name second, so a retry after a partial failure converges.
 */
export async function applyRepositoryName(
  connection: NamedConnection,
  observedFullName: string
) {
  if (!FULL_NAME.test(observedFullName)) return connection.fullName
  if (observedFullName === connection.fullName) return observedFullName
  await rewriteGitHubLinkUrls(connection, connection.fullName, observedFullName)
  await repository.updateConnectionName(
    connection.tenantId,
    connection.repositoryId,
    observedFullName
  )
  return observedFullName
}

/** Installation lifecycle. Unknown installations were never registered and are ignored. */
export async function applyInstallationEvent(
  installationId: string,
  event: StoredInstallationEvent
) {
  const installation = await repository.getInstallation(installationId)
  if (!installation) return
  const at = BigInt(nowUnixSeconds())
  const grants = {
    ...(event.permissions ? { permissions: event.permissions } : {}),
    ...(event.events ? { events: event.events } : {}),
  }
  switch (event.action) {
    case 'created':
    case 'unsuspend':
      await repository.updateInstallation(installationId, {
        ...grants,
        state: 'active',
        suspendedAt: null,
        removedAt: null,
      })
      return
    case 'new_permissions_accepted':
      await repository.updateInstallation(installationId, grants)
      return
    case 'suspend':
      if (installation.state === 'suspended') return
      await repository.updateInstallation(installationId, {
        ...grants,
        state: 'suspended',
        suspendedAt: BigInt(event.suspendedAt ?? nowUnixSeconds()),
      })
      await notifyIntegrationDisconnected({
        tenantId: installation.tenantId,
        installationId,
        state: 'suspended',
        at: Number(at),
      })
      return
    case 'deleted':
      if (installation.state === 'removed') return
      // History, links and pull requests are kept; only provider writes stop.
      await repository.updateInstallation(installationId, {
        state: 'removed',
        removedAt: at,
      })
      await repository.disableInstallationConnections(installationId, at)
      await notifyIntegrationDisconnected({
        tenantId: installation.tenantId,
        installationId,
        state: 'removed',
        at: Number(at),
      })
      return
  }
}

export async function applyInstallationRepositories(
  installationId: string,
  event: StoredInstallationRepositories
) {
  const at = BigInt(nowUnixSeconds())
  for (const added of event.added) {
    const connections = await repository.webhookConnections(
      installationId,
      added.id
    )
    for (const connection of connections) {
      await applyRepositoryName(connection, added.fullName)
      await repository.updateRepositoryConnections(installationId, added.id, {
        enabled: true,
        removedAt: null,
        ...(added.isPrivate === null ? {} : { isPrivate: added.isPrivate }),
      })
    }
  }
  for (const removed of event.removed)
    await repository.updateRepositoryConnections(installationId, removed.id, {
      enabled: false,
      removedAt: at,
    })
}

/** Repository snapshot events: rename, transfer, archive, visibility, default branch, deletion. */
export async function applyRepositoryEvent(
  installationId: string,
  githubRepositoryId: string,
  event: StoredRepositoryEvent
) {
  const connections = await repository.webhookConnections(
    installationId,
    githubRepositoryId
  )
  if (connections.length === 0) return
  if (event.action === 'renamed' || event.action === 'transferred')
    for (const connection of connections)
      await applyRepositoryName(connection, event.fullName)
  if (event.action === 'deleted') {
    await repository.updateRepositoryConnections(
      installationId,
      githubRepositoryId,
      { enabled: false, removedAt: BigInt(nowUnixSeconds()) }
    )
    return
  }
  const data: Parameters<typeof repository.updateRepositoryConnections>[2] = {}
  if (event.action === 'archived') data.isArchived = true
  if (event.action === 'unarchived') data.isArchived = false
  if (event.action === 'privatized') data.isPrivate = true
  if (event.action === 'publicized') data.isPrivate = false
  if (
    event.action === 'edited' &&
    event.defaultBranchChanged &&
    event.defaultBranch
  )
    data.defaultBranch = event.defaultBranch
  if (Object.keys(data).length > 0)
    await repository.updateRepositoryConnections(
      installationId,
      githubRepositoryId,
      data
    )
}

/** Repository facts observed through the API (reconcile) heal any missed event. */
export async function syncRepositoryFacts(
  connection: NamedConnection & {
    installationId: string
    githubRepositoryId: string
  },
  remote: {
    fullName: string
    defaultBranch: string
    isPrivate: boolean
    isArchived: boolean
  }
) {
  const fullName = await applyRepositoryName(connection, remote.fullName)
  await repository.updateRepositoryConnections(
    connection.installationId,
    connection.githubRepositoryId,
    {
      defaultBranch: remote.defaultBranch,
      isPrivate: remote.isPrivate,
      isArchived: remote.isArchived,
    }
  )
  return fullName
}
