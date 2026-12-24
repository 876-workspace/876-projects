import type { FleetSnapshot } from '../delivery.fleet-repository.js'

type Read = (tenantId: string, now: number) => unknown

/**
 * `delivery.fleet-repository` for a test that mocks the tables one by one.
 * Pass it to `vi.mock` so the fleet read serves what those mocks return.
 */
export const fleetReadFrom = (reads: {
  machines: Read
  bindings: Read
  limits: Read
  locks: Read
  accounts: Read
  routes: Read
}) => ({
  readFleet: async (tenantId: string, now: number) =>
    Object.fromEntries(
      await Promise.all(
        Object.entries(reads).map(async ([name, read]) => [
          name,
          await read(tenantId, now),
        ])
      )
    ) as FleetSnapshot,
})
