import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { lstat, open, readFile, realpath } from 'node:fs/promises'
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

/** A report file as it was before the worker started. */
export type ReportFileState = { ino: number; size: number; sha256: string }

/**
 * The report file that is already there when a worker starts, null for none and
 * undefined when that cannot be read.
 * Times do not show whose file it is: the clock of the files and that of this
 * program can differ by some milliseconds.
 */
export async function reportFileState(
  cwd: string,
  reportPath: string | null | undefined
): Promise<ReportFileState | null | undefined> {
  if (!reportPath) return null
  try {
    const path = resolve(cwd, reportPath)
    const file = await lstat(path)
    return {
      ino: file.ino,
      size: file.size,
      // A larger file is never taken, so its text does not matter.
      sha256:
        file.isFile() && file.size <= MAX_BYTES
          ? sha256(await readFile(path))
          : '',
    }
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined
  }
}

const sha256 = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex')

/** Only the named report produced in this run's worktree, never arbitrary local files. */
export async function readWorkerFileReport(input: {
  cwd: string | null
  reportPath: string | null | undefined
  /** What `reportFileState` saw; undefined when nothing looked. */
  before: ReportFileState | null | undefined
}): Promise<string | null> {
  if (!input.cwd || !input.reportPath || input.before === undefined)
    return null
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
      const written = bytes.subarray(0, bytesRead)
      // An earlier worker's file that this one never wrote to.
      if (
        input.before &&
        input.before.ino === before.ino &&
        input.before.size === before.size &&
        input.before.sha256 === sha256(written)
      )
        return null
      const text = new TextDecoder('utf-8', { fatal: true })
        .decode(written)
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
  markdown: string,
  { reportsUnknown = false } = {}
): CreateExecutionReportInput {
  return {
    kind: 'handoff',
    // A final one would replace the report that the worker may have filed.
    ...(reportsUnknown
      ? { status: 'partial' as const }
      : { status: 'final' as const, result: 'partial' as const }),
    title: 'Worker report (ended early)',
    summary:
      'Recovered from the report file named for this execution. The worker ended without submitting a report directly; completion and checks are unverified.',
    bodyMarkdown: markdown,
    sourceRef: workerFileSourceRef(executionId),
  }
}
