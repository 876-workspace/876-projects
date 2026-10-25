import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/platform'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'

export function usersRetrieve(
  args: z.output<typeof contracts.usersRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .users.retrieve(...args)
}

export function membershipsListRouting(
  args: z.output<typeof contracts.membershipsListRoutingArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .memberships.listRouting(...args)
}

export function subscriptionsRetrieve(
  args: z.output<typeof contracts.subscriptionsRetrieveArgsSchema>,
  context: HostContext
) {
  return providers.identity
    .createHostPlatformClient(context.requestId)
    .subscriptions.retrieve(...args)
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
