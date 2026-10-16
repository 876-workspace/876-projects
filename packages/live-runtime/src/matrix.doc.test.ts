import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildSupportMatrix,
  guardHarnessList,
  renderMatrixMarkdown,
} from './matrix'
import {
  capabilityFromCertify,
  loadCapabilityRecords,
  runCertifySuite,
  saveCapabilityRecord,
} from './index'

/**
 * The checked-in support matrix is generated from fake-harness suite runs,
 * not fixtures. Inspect `876 matrix --markdown` after `876 certify --all --save`
 * and update the checked-in projection from that generated output.
 */
describe('support matrix doc', () => {
  it('matches freshly generated suite output', async () => {
    const home = await mkdtemp(join(tmpdir(), 'matrix-doc-'))
    for (const harness of guardHarnessList()) {
      const report = await runCertifySuite(harness, {
        harnessVersion: null,
        homeDir: home,
        platform: 'linux',
        projectRoot: home,
      })
      expect(report.results.every((result) => result.pass)).toBe(true)
      await saveCapabilityRecord(home, capabilityFromCertify(report))
    }
    const rows = buildSupportMatrix(await loadCapabilityRecords(home))
    const fresh = renderMatrixMarkdown(rows)
    const checkedIn = await readFile(
      new URL('../SUPPORT-MATRIX.md', import.meta.url),
      'utf8'
    )
    expect(fresh).toBe(checkedIn)
  }, 120000)
})
