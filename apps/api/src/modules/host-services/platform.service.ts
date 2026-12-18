import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/platform'
import { providers } from '../../providers/index.js'
import { sharedCached, sha256Hex } from '../../http/shared-cache.js'
import type { HostContext } from './host-context.js'

/** Per org/user platform reads are reused across isolates for a minute. */
const PLATFORM_READ_TTL_MS = 60_000

/** Cache keys name the org, actor and token hash plus a hash of the arguments. */
export function hostReadKey(
  operation: string,
  args: unknown,
  context: HostContext
): string {
  return JSON.stringify([
    operation,
    context.organizationId,
    context.actorUserId ?? null,
    context.accessToken ? sha256Hex(context.accessToken) : null,
    sha256Hex(JSON.stringify(args)),
  ])
}

/** Only a successful answer is cached; any error is asked again. */
export function cachedHostRead<V extends { error: unknown }>(
  operation: string,
  args: unknown,
  context: HostContext,
  load: () => Promise<V>
): Promise<V> {
  return sharedCached(
    `host-${operation}`,
    hostReadKey(operation, args, context),
    PLATFORM_READ_TTL_MS,
    load,
    (result) => !result.error
  )
}

export function usersRetrieve(
  args: z.output<typeof contracts.usersRetrieveArgsSchema>,
  context: HostContext
) {
  return cachedHostRead('users.retrieve', args, context, () =>
    providers.identity
      .createHostPlatformClient(context.requestId)
      .users.retrieve(...args)
  )
}

export function membershipsListRouting(
  args: z.output<typeof contracts.membershipsListRoutingArgsSchema>,
  context: HostContext
) {
  return cachedHostRead('memberships.list-routing', args, context, () =>
    providers.identity
      .createHostPlatformClient(context.requestId)
      .memberships.listRouting(...args)
  )
}

export function subscriptionsRetrieve(
  args: z.output<typeof contracts.subscriptionsRetrieveArgsSchema>,
  context: HostContext
) {
  return cachedHostRead('subscriptions.retrieve', args, context, () =>
    providers.identity
      .createHostPlatformClient(context.requestId)
      .subscriptions.retrieve(...args)
  )
}

export function subscriptionsCreate(
  args: z.output<typeof contracts.subscriptionsCreateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .subscriptions.create(...args)
}

export function organizationsCreate(
  args: z.output<typeof contracts.organizationsCreateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .organizations.create(...args)
}

export function provisioningRetrievePublished(
  args: z.output<typeof contracts.provisioningRetrievePublishedArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .provisioning.retrievePublished(...args)
}

export function featuresEvaluate(
  args: z.output<typeof contracts.featuresEvaluateArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .features.evaluate(...args)
}

export function featuresEvaluateDetails(
  args: z.output<typeof contracts.featuresEvaluateDetailsArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .features.evaluateDetails(...args)
}
