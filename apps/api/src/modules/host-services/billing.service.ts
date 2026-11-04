import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/billing'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'

export function projectsList(
  args: z.output<typeof contracts.projectsListArgsSchema>,
  context: HostContext
) {
  return providers.billing
    .createSessionClient(
      context.organizationId,
      context.accessToken,
      context.requestId
    )
    .projects.list(...args)
}

export function projectsProfitability(
  args: z.output<typeof contracts.projectsProfitabilityArgsSchema>,
  context: HostContext
) {
  return providers.billing
    .createSessionClient(
      context.organizationId,
      context.accessToken,
      context.requestId
    )
    .projects.profitability(...args)
}
