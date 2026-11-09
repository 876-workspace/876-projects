import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import type { DelegationApi } from './daemon/delegations.js'

const run = promisify(execFile)
const GIT_TIMEOUT_MS = 5000

async function defaultGit(cwd: string, args: string[]): Promise<string> {
  const result = await run('git', args, {
    cwd,
    timeout: GIT_TIMEOUT_MS,
    maxBuffer: 16 * 1024 * 1024,
  })
  return result.stdout
}

export type RecordCommitDeps = {
  cwd: string
  api: DelegationApi | null
  print: (line: string) => void
  git?: (args: string[]) => Promise<string>
}

export async function recordCommitCommand(
  args: string[],
  deps: RecordCommitDeps
): Promise<number> {
  const runIndex = args.indexOf('--run')
  if (runIndex === -1 || !args[runIndex + 1]) {
    deps.print('Usage: eight76 commits record [<sha>] --run <runId>')
    return 2
  }

  const runId = args[runIndex + 1]!
  const remaining = args.filter((_, i) => i !== runIndex && i !== runIndex + 1)
  const target = remaining[0] ?? 'HEAD'
  let shortSha = target === 'HEAD' ? 'HEAD' : target.slice(0, 7)

  const git = deps.git ?? ((gitArgs: string[]) => defaultGit(deps.cwd, gitArgs))

  try {
    const showOutput = await git([
      'show',
      '--name-status',
      '--format=%H%n%P%n%ct',
      '--no-renames',
      target,
    ])
    const lines = showOutput.split(/\r?\n/)
    const sha = lines[0]?.trim() ?? ''
    if (!sha) {
      throw new Error(`Could not determine commit SHA for ${target}`)
    }
    shortSha = sha.slice(0, 7)

    const rawParent = lines[1]?.trim() ?? ''
    const parentSha =
      rawParent.length > 0 ? (rawParent.split(/\s+/)[0] ?? null) : null

    const rawTime = lines[2]?.trim() ?? ''
    const committedAt = parseInt(rawTime, 10) || Math.floor(Date.now() / 1000)

    const paths: Array<{
      path: string
      oldPath?: string | null
      status: 'added' | 'modified' | 'deleted' | 'renamed'
    }> = []

    for (let i = 3; i < lines.length; i++) {
      const line = lines[i]?.trim()
      if (!line) continue
      const tabIndex = line.indexOf('\t')
      if (tabIndex === -1) continue
      const statusCode = line.slice(0, tabIndex).trim()
      const pathPart = line.slice(tabIndex + 1).trim()
      const subParts = pathPart.split('\t')
      let status: 'added' | 'modified' | 'deleted' | 'renamed' = 'modified'
      let filePath = pathPart
      let oldPath: string | null | undefined = undefined

      if (statusCode.startsWith('A')) {
        status = 'added'
      } else if (statusCode.startsWith('D')) {
        status = 'deleted'
      } else if (statusCode.startsWith('R')) {
        status = 'renamed'
        if (subParts.length >= 2) {
          oldPath = subParts[0]!.replace(/^"|"$/g, '').trim()
          filePath = subParts[1]!.replace(/^"|"$/g, '').trim()
        }
      } else {
        status = 'modified'
      }
      filePath = filePath.replace(/^"|"$/g, '')
      paths.push({
        path: filePath,
        ...(oldPath !== undefined ? { oldPath } : {}),
        status,
      })
    }

    if (!deps.api) {
      deps.print(
        `Could not record commit ${shortSha}: not logged in to 876 Projects`
      )
      return 1
    }

    const remoteUrl = await git(['remote', 'get-url', 'origin'])
      .then((out) => out.trim() || undefined)
      .catch(() => undefined)

    const result = await deps.api.projects.delivery.attribution.recordCommit(
      deps.api.organizationId,
      runId,
      {
        sha,
        parentSha,
        committedAt,
        ...(remoteUrl ? { remoteUrl } : {}),
        paths,
      }
    )

    if (result.error) {
      deps.print(`Could not record commit ${shortSha}: ${result.error.message}`)
      return 1
    }

    deps.print(
      `Recorded commit ${shortSha} (${paths.length} files) on Run ${runId}.`
    )
    return 0
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    deps.print(`Could not record commit ${shortSha}: ${message}`)
    return 1
  }
}
