import {
  createDaemonClient,
  daemonPaths,
  formatHeadroom,
} from '@876/projects/agent-daemon'

import type { HostEnvironment } from '../env.js'

/** The local daemon's worker headroom, or null when it is not running. */
export async function daemonHeadroom(env: HostEnvironment) {
  try {
    const { headroom } = await createDaemonClient(
      daemonPaths(env.homeDir, process.env).socket
    ).call('status', {})
    return headroom ?? null
  } catch {
    return null
  }
}

/** The one line `eight76 doctor` and `eight76 mcp doctor` both print. */
export async function headroomLine(env: HostEnvironment): Promise<string> {
  const headroom = await daemonHeadroom(env)
  return `Worker headroom: ${headroom ? formatHeadroom(headroom) : 'unknown (daemon not running or predates it)'}`
}
