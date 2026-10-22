import { BillingStockReservationSchema } from '../schemas'
import { IntegrationRequest } from '../request'
import type { IntegrationRuntime } from '../runtime'
import type {
  BillingStockReservation,
  BillingStockReservationCreateParams,
} from '../types'

function collectionPath(organizationId: string): string {
  return `/api/v1/integrations/organizations/${encodeURIComponent(organizationId)}/stock-reservations`
}

function reservationPath(organizationId: string, reservationId: string) {
  return `${collectionPath(organizationId)}/${encodeURIComponent(reservationId)}`
}

/** `$876.billing.stockReservations.*` — versioned stock reservation lifecycle. */
export function createIntegrationStockReservationsResource(
  runtime: IntegrationRuntime
) {
  return {
    create(
      organizationId: string,
      params: BillingStockReservationCreateParams
    ) {
      return IntegrationRequest<BillingStockReservation>(
        runtime,
        {
          method: 'POST',
          path: collectionPath(organizationId),
          body: params,
        },
        BillingStockReservationSchema
      )
    },

    commit(organizationId: string, reservationId: string) {
      return IntegrationRequest<BillingStockReservation>(
        runtime,
        {
          method: 'POST',
          path: `${reservationPath(organizationId, reservationId)}/commit`,
          body: {},
        },
        BillingStockReservationSchema
      )
    },

    fulfill(organizationId: string, reservationId: string) {
      return IntegrationRequest<BillingStockReservation>(
        runtime,
        {
          method: 'POST',
          path: `${reservationPath(organizationId, reservationId)}/fulfill`,
          body: {},
        },
        BillingStockReservationSchema
      )
    },

    release(organizationId: string, reservationId: string) {
      return IntegrationRequest<BillingStockReservation>(
        runtime,
        {
          method: 'POST',
          path: `${reservationPath(organizationId, reservationId)}/release`,
          body: {},
        },
        BillingStockReservationSchema
      )
    },
  }
}
