import {
  link,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { readWorkerFileReport, workerFileReport } from './worker-file-report.js'

let root: string
let cwd: string
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'worker-file-report-'))
  cwd = join(root, 'worktree')
  await mkdir(cwd)
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const read = (reportPath: string, startedAt = Date.now() - 5000) =>
  readWorkerFileReport({ cwd, reportPath, startedAt })

describe('readWorkerFileReport', () => {
  it('takes fresh text from the configured file and redacts secret material', async () => {
    const path = join(cwd, 'work.md')
    await writeFile(
      path,
      'Partial work\nAuthorization: Bearer example-token-4834'
    )
    const markdown = await read('work.md')
    expect(markdown).toBe('Partial work\nAuthorization: Bearer [redacted]')
    expect(workerFileReport('exe_1', markdown!)).toMatchObject({
      kind: 'handoff',
      status: 'final',
      result: 'partial',
      sourceRef: 'daemon:worker-file:exe_1',
      title: 'Worker report (ended early)',
    })
  })

  it('rejects stale, empty, oversized, binary and non-report files', async () => {
    const stale = join(cwd, 'stale.md')
    await writeFile(stale, 'Old report')
    await utimes(stale, 1, 1)
    await writeFile(join(cwd, 'empty.md'), ' \n ')
    await writeFile(join(cwd, 'large.md'), 'x'.repeat(65537))
    await writeFile(join(cwd, 'binary.md'), Buffer.from([0, 255]))
    await writeFile(join(cwd, 'config.json'), '{}')
    for (const name of [
      'stale.md',
      'empty.md',
      'large.md',
      'binary.md',
      'config.json',
    ])
      expect(await read(name)).toBeNull()
  })

  it('does not follow symlinks or hard links to other files or allow an outside path', async () => {
    const outside = join(root, 'private.md')
    await writeFile(outside, 'must remain outside')
    await symlink(outside, join(cwd, 'link.md'))
    await symlink(root, join(cwd, 'outside'))
    await link(outside, join(cwd, 'alias.md'))
    for (const name of [
      outside,
      '../private.md',
      'link.md',
      'outside/private.md',
      'alias.md',
    ])
      expect(await read(name)).toBeNull()
  })
})
