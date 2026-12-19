import { mkdir, mkdtemp, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { retryDocsDrafts } from './run-docs-drafts.js'

async function saved(root: string, name: string, body: unknown) {
  const directory = path.join(root, '.876/docs-drafts/run_1')
  await mkdir(directory, { recursive: true })
  await writeFile(
    path.join(directory, name),
    typeof body === 'string' ? body : JSON.stringify(body)
  )
}

const file = (batchId: string) => ({
  version: 1,
  runId: 'run_1',
  projectRef: 'prj_1',
  batchId,
  executionId: 'exec_1',
  savedAt: '2026-12-19T00:00:00Z',
  error: 'service down',
  units: [{ unitKey: `sdk-method:pkg/${batchId}`, kind: 'sdk-method' }],
})

describe('retryDocsDrafts (D10)', () => {
  it('delivers saved batches, removes delivered files and keeps refused or broken ones', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'finalize-drafts-'))
    await saved(root, 'a.json', file('a'))
    await saved(root, 'b.json', file('b'))
    await saved(root, 'c.json', '{not json')
    const write = vi.fn(async (_project: string, input: { batchId: string }) =>
      input.batchId === 'b'
        ? {
            error: {
              code: 'projects/invalid-request',
              message: 'Missing fields.',
            },
          }
        : { error: null }
    )
    const result = await retryDocsDrafts({ root, runId: 'run_1', write })
    expect(write).toHaveBeenCalledWith('prj_1', {
      batchId: 'a',
      executionId: 'exec_1',
      units: file('a').units,
    })
    expect(result.delivered).toEqual(['.876/docs-drafts/run_1/a.json'])
    expect(result.remaining).toEqual([
      {
        file: '.876/docs-drafts/run_1/b.json',
        reason: 'projects/invalid-request: Missing fields.',
      },
      { file: '.876/docs-drafts/run_1/c.json', reason: 'not valid JSON' },
    ])
    expect(
      (await readdir(path.join(root, '.876/docs-drafts/run_1'))).sort()
    ).toEqual(['b.json', 'c.json'])
  })

  it('does nothing when there are no saved drafts', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'finalize-drafts-'))
    const write = vi.fn()
    expect(await retryDocsDrafts({ root, runId: 'run_1', write })).toEqual({
      delivered: [],
      remaining: [],
    })
    expect(write).not.toHaveBeenCalled()
  })
})
