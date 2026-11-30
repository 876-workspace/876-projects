import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { normalizeRepository } from '@876/projects/repository-identity'
import { machineId } from './daemon/machine.js'

const run = promisify(execFile)

async function git(cwd: string, args: string[]): Promise<string | undefined> {
  try {
    const { stdout } = await run('git', args, { cwd, timeout: 3000 })
    return stdout.trim() || undefined
  } catch {
    return undefined
  }
}

/**
 * Where a launch will work, for its Issue claim: this machine, the repository
 * and the branch. Anything unavailable is left out, and a claim without a
 * repository overlaps no other scope.
 */
export async function claimContext(
  homeDir: string,
  cwd: string
): Promise<{ machineId?: string; repository?: string; branch?: string }> {
  const [machine, repository, branch] = await Promise.all([
    machineId(homeDir).catch(() => undefined),
    git(cwd, ['remote', 'get-url', 'origin']),
    git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']),
  ])
  return {
    ...(machine ? { machineId: machine } : {}),
    ...(repository && normalizeRepository(repository)
      ? { repository: normalizeRepository(repository) }
      : {}),
    ...(branch && branch !== 'HEAD' ? { branch } : {}),
  }
}

/** The holder line for a refused claim, with the way to share the Issue. */
export function claimRefusalLine(error: {
  code: string
  message: string
}): string | null {
  if (error.code !== 'ISSUE_CLAIMED' && error.code !== 'SCOPE_CONFLICT')
    return null
  return `Error [${error.code}]: ${error.message} Pass --join to share it.`
}
