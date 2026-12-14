import { constants } from 'node:fs'
import { lstat, open, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import type { CreateExecutionReportInput } from '@876/projects'

import { redactSecrets } from './redact.js'

const MAX_BYTES = 64 * 1024

function inside(root: string, path: string): boolean {
  const child = relative(root, path)
  return (
    Boolean(child) &&
    !isAbsolute(child) &&
    child !== '..' &&
    !child.startsWith(`..${sep}`)
  )
}

/** Only the named report produced in this run's worktree, never arbitrary local files. */
export async function readWorkerFileReport(input: {
  cwd: string | null
  reportPath: string | null | undefined
  startedAt: number | null
}): Promise<string | null> {
  if (!input.cwd || !input.reportPath || input.startedAt === null) return null
  const requested = resolve(input.cwd, input.reportPath)
  if (
    !inside(resolve(input.cwd), requested) ||
    !/\.(?:md|markdown|txt)$/i.test(requested)
  )
    return null
  try {
    const [root, target] = await Promise.all([
      realpath(input.cwd),
      realpath(requested),
    ])
    if (
      !inside(root, target) ||
      relative(root, target)
        .split(sep)
        .some((part) => part.startsWith('.'))
    )
      return null
    const expected = await lstat(requested)
    if (
      !expected.isFile() ||
      expected.nlink !== 1 ||
      expected.mtimeMs < input.startedAt ||
      expected.size === 0 ||
      expected.size > MAX_BYTES
    )
      return null

    // Open nonblocking and do not follow a replaced symlink. Match the opened
    // inode to the regular file that passed the workspace and freshness checks.
    const file = await open(
      requested,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    )
    try {
      const before = await file.stat()
      if (
        !before.isFile() ||
        before.dev !== expected.dev ||
        before.ino !== expected.ino ||
        before.nlink !== 1 ||
        before.size !== expected.size ||
        before.mtimeMs !== expected.mtimeMs
      )
        return null
      // On Linux verify the actual descriptor target so changing an ancestor
      // symlink during validation cannot redirect a read outside the worktree.
      if (process.platform === 'linux') {
        if ((await realpath(`/proc/self/fd/${file.fd}`)) !== target) return null
      } else if ((await realpath(requested)) !== target) return null
      const bytes = Buffer.alloc(before.size + 1)
      const { bytesRead } = await file.read(bytes, 0, bytes.length, 0)
      const after = await file.stat()
      if (
        bytesRead !== before.size ||
        after.size !== before.size ||
        after.mtimeMs !== before.mtimeMs
      )
        return null
      const text = new TextDecoder('utf-8', { fatal: true })
        .decode(bytes.subarray(0, bytesRead))
        .trim()
      if (!text || /[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) return null
      return redactSecrets(text)
    } finally {
      await file.close()
    }
  } catch {
    return null
  }
}

export const workerFileSourceRef = (executionId: string) =>
  `daemon:worker-file:${executionId}`

export function workerFileReport(
  executionId: string,
  markdown: string
): CreateExecutionReportInput {
  return {
    kind: 'handoff',
    status: 'final',
    result: 'partial',
    title: 'Worker report (ended early)',
    summary:
      'Recovered from the report file named for this execution. The worker ended without submitting a report directly; completion and checks are unverified.',
    bodyMarkdown: markdown,
    sourceRef: workerFileSourceRef(executionId),
  }
}
