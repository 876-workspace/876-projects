import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  capabilityFromCertify,
  certifiedLevel,
  loadCapabilityRecords,
  saveCapabilityRecord,
} from './capabilities'
import { runCertifySuite } from './certify'

describe('capability registry', () => {
  it('generates signed records from certify reports', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-caps-'))
    const report = await runCertifySuite('cursor', {
      homeDir,
      platform: 'linux',
      harnessVersion: '2.0.0',
    })
    const record = capabilityFromCertify(report)
    expect(record).toMatchObject({
      harness: 'cursor',
      versionRange: '2.0.0',
      level: 'L1',
      suiteVersion: report.suiteVersion,
      provenance: 'fake-harness',
    })
    expect(record.todo).toEqual({ tool: null, mirror: 'none' })
    const dataDir = join(homeDir, '.876', 'runtime')
    await saveCapabilityRecord(dataDir, record)
    const loaded = await loadCapabilityRecords(dataDir)
    expect(loaded).toEqual([{ harness: 'cursor', status: 'certified', record }])
    expect(certifiedLevel(loaded, 'cursor')).toBe('L1')
    expect(certifiedLevel(loaded, 'gemini-cli')).toBe('L1')
  })

  it('rejects tampered, swapped, and malformed records', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-caps-'))
    const report = await runCertifySuite('codex', { homeDir })
    const dataDir = join(homeDir, '.876', 'runtime')
    await saveCapabilityRecord(dataDir, capabilityFromCertify(report))
    const path = join(dataDir, 'capabilities', 'codex.json')
    const signed = JSON.parse(await readFile(path, 'utf8'))
    // Tamper with the level: signature must fail.
    signed.record.level = 'L3'
    await writeFile(path, JSON.stringify(signed))
    expect(await loadCapabilityRecords(dataDir)).toEqual([
      { harness: 'codex', status: 'tampered' },
    ])
    expect(certifiedLevel(await loadCapabilityRecords(dataDir), 'codex')).toBe(
      'L1'
    )
    // Swapped filename: rejected as unparseable.
    await writeFile(
      join(dataDir, 'capabilities', 'cursor.json'),
      JSON.stringify({ record: signed.record, signature: signed.signature })
    )
    const loaded = await loadCapabilityRecords(dataDir)
    expect(loaded.find((entry) => entry.harness === 'cursor')?.status).toBe(
      'unparseable'
    )
    await writeFile(join(dataDir, 'capabilities', 'junk.json'), 'nope')
    expect(
      (await loadCapabilityRecords(dataDir)).find(
        (entry) => entry.harness === 'junk'
      )?.status
    ).toBe('unparseable')
  })
})
