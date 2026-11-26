import {
  createDaemonClient,
  daemonPaths,
  formatHeadroom,
} from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../env.js'

/** The local daemon's worker headroom, or null when it is not running. */
export async function daemonHeadroom(
  env: HostEnvironment,
  processEnv: Record<string, string | undefined> = process.env
) {
  try {
    const { headroom } = await createDaemonClient(
      daemonPaths(env.homeDir, processEnv).socket
    ).call('status', {})
    return headroom ?? null
  } catch {
    return null
  }
}

/** Formats already-fetched worker headroom for doctor output. */
export function formatHeadroomLine(
  headroom: Awaited<ReturnType<typeof daemonHeadroom>>
): string {
  return `Worker headroom: ${headroom ? formatHeadroom(headroom) : 'unknown (daemon not running or predates it)'}`
}

/** The one line `eight76 doctor` and `eight76 mcp doctor` both print. */
export async function headroomLine(
  env: HostEnvironment,
  processEnv: Record<string, string | undefined> = process.env
): Promise<string> {
  return formatHeadroomLine(await daemonHeadroom(env, processEnv))
}
