import { mkdtemp, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { docsDraftsRecoveryFileSchema } from '@876/projects/contracts'

import {
  isDocsServiceOutage,
  saveDocsDraftsForRecovery,
} from './docs-drafts-recovery.js'

describe('docs drafts recovery (D10)', () => {
  it('saves a batch under .876/docs-drafts/<runId>/ in the recovery format', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'docs-drafts-'))
    const saved = await saveDocsDraftsForRecovery({
      root,
      runId: 'run_1',
      projectRef: 'prj_1',
      batchId: 'batch/1',
      executionId: 'exec_1',
      error: 'service down',
      units: [{ unitKey: 'sdk-method:pkg/issues.create', kind: 'sdk-method' }],
      now: new Date('2026-12-19T00:00:00Z'),
    })
    expect(saved).toBe('.876/docs-drafts/run_1')
    const files = await readdir(path.join(root, saved))
    expect(files).toEqual(['batch_1.json'])
    const file = docsDraftsRecoveryFileSchema.parse(
      JSON.parse(await readFile(path.join(root, saved, files[0]!), 'utf8'))
    )
    expect(file).toMatchObject({
      runId: 'run_1',
      projectRef: 'prj_1',
      executionId: 'exec_1',
    })
  })

  it('treats an unreachable service as an outage, not a refusal', () => {
    expect(isDocsServiceOutage({ code: 'projects/api-unavailable' })).toBe(true)
    expect(isDocsServiceOutage({ code: 'projects/internal-error' })).toBe(true)
    expect(isDocsServiceOutage({ code: 'projects/invalid-request' })).toBe(
      false
    )
  })
})
