import type { FleetStatus } from '@876/projects'

/** One timeout for every fleet read, shared by `fleet status` and `delegate`. */
export const FLEET_READ_TIMEOUT_MS = 10_000

export type FleetReadResult =
  | { ok: true; fleet: FleetStatus }
  | { ok: false; reason: string }

type FleetRetrieve = (
  organizationId: string,
  options: { signal: AbortSignal; machine?: string }
) => Promise<{
  data?: FleetStatus | null
  error?: { code?: string; message?: string } | null
}>

export type FleetReaderApi = {
  organizationId: string
  projects: { delivery: { fleet?: { retrieve?: FleetRetrieve } } }
}

function describeFailure(error: unknown, timeoutMs: number): string {
  if (error instanceof Error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      return `the fleet read timed out after ${timeoutMs} ms`
    }
    return `the fleet read failed: ${error.message}`
  }
  return `the fleet read failed: ${String(error)}`
}

/** Reads the server fleet once and says why when it cannot. */
export async function readFleetStatus(
  api: FleetReaderApi,
  options: { timeoutMs?: number } = {}
): Promise<FleetReadResult> {
  const timeoutMs = options.timeoutMs ?? FLEET_READ_TIMEOUT_MS
  const fleet = api.projects.delivery.fleet
  if (typeof fleet?.retrieve !== 'function') {
    return {
      ok: false,
      reason: 'the projects client has no fleet.retrieve method',
    }
  }
  try {
    const res = await fleet.retrieve(api.organizationId, {
      signal: AbortSignal.timeout(timeoutMs),
    })
    if (res?.data) return { ok: true, fleet: res.data }
    const detail = res?.error
      ? `${res.error.code ?? 'error'}${res.error.message ? `: ${res.error.message}` : ''}`
      : 'the response had no data'
    return { ok: false, reason: `the fleet read returned ${detail}` }
  } catch (error) {
    return { ok: false, reason: describeFailure(error, timeoutMs) }
  }
}
