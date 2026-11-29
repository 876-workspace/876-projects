import type { z } from 'zod'
import type * as contracts from '@876/projects/host-contracts/billing'
import { providers } from '../../providers/index.js'
import type { HostContext } from './host-context.js'

const legacyHostedCapabilities: contracts.BillingCapabilities = {
  projections: true,
  externalBilling: true,
  projectInvoiceDrafts: false,
}

function capabilitiesOfProvider() {
  return providers.billing.capabilities ?? legacyHostedCapabilities
}

export async function capabilities() {
  return { data: capabilitiesOfProvider(), error: null }
}

const projectionUnavailable = {
  data: null,
  error: {
    code: 'billing/local-unavailable',
    message: 'Financial projections are unavailable for this installation.',
    httpStatus: 503,
  },
}

export async function projectsList(
  args: z.output<typeof contracts.projectsListArgsSchema>,
  context: HostContext
) {
  if (!capabilitiesOfProvider().projections) return projectionUnavailable
  return providers.billing
    .createSessionClient(
      context.organizationId,
      context.accessToken,
      context.requestId
    )
    .projects.list(...args)
}

export async function projectsProfitability(
  args: z.output<typeof contracts.projectsProfitabilityArgsSchema>,
  context: HostContext
) {
  if (!capabilitiesOfProvider().projections) return projectionUnavailable
  return providers.billing
    .createSessionClient(
      context.organizationId,
      context.accessToken,
      context.requestId
    )
    .projects.profitability(...args)
}
