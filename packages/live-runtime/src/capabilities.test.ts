import { mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  capabilityFromCertify,
  certifiedLevel,
  loadCapabilityRecords,
  resolveCapability,
  saveCapabilityRecord,
  type CapabilityRecord,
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
      evidence: 'simulator-passed',
    })
    expect(record.todo).toEqual({ tool: null, mirror: 'none' })
    const dataDir = join(homeDir, '.876', 'runtime')
    await saveCapabilityRecord(dataDir, record)
    const loaded = await loadCapabilityRecords(dataDir)
    expect(loaded).toEqual([
      { harness: 'cursor', status: 'simulator-passed', record },
    ])
    expect(certifiedLevel(loaded, 'cursor', '2.0.0')).toBe('L1')
    expect(certifiedLevel(loaded, 'gemini-cli', '2.0.0')).toBe('L1')
    expect(certifiedLevel(loaded, 'aider', '2.0.0')).toBe('L0')
    expect(resolveCapability(loaded, 'cursor', '2.0.0')).toBeNull()
  })

  it('retains multiple version records without inheriting certification', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-caps-'))
    const dataDir = join(homeDir, '.876', 'runtime')
    const first = capabilityFromCertify(
      await runCertifySuite('cursor', { homeDir, harnessVersion: '1.0.0' })
    )
    const second = capabilityFromCertify(
      await runCertifySuite('cursor', { homeDir, harnessVersion: '2.0.0' })
    )
    await saveCapabilityRecord(dataDir, first)
    await saveCapabilityRecord(dataDir, second)
    const loaded = await loadCapabilityRecords(dataDir)
    expect(
      loaded.map((entry) => 'record' in entry && entry.record.versionRange)
    ).toEqual(['1.0.0', '2.0.0'])
    expect(resolveCapability(loaded, 'cursor', '3.0.0')).toBeNull()
    expect(certifiedLevel(loaded, 'cursor', '3.0.0')).toBe('L1')
  })

  it('resolves a bounded vendor claim only for versions inside its range', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-caps-'))
    const dataDir = join(homeDir, '.876', 'runtime')
    const simulated = capabilityFromCertify(
      await runCertifySuite('codex', { homeDir, harnessVersion: '0.124.0' })
    )
    const vendor: CapabilityRecord = {
      ...simulated,
      versionRange: '>=0.124.0 <0.125.0',
      level: 'L2',
      evidence: 'vendor-certified',
      vendorEvidence: { source: 'harness-run', artifactDigest: 'sha256:proof' },
    }
    await saveCapabilityRecord(dataDir, {
      ...simulated,
      versionRange: vendor.versionRange,
    })
    await saveCapabilityRecord(dataDir, vendor)
    const loaded = await loadCapabilityRecords(dataDir)
    expect(loaded).toHaveLength(2)
    expect(resolveCapability(loaded, 'codex', '0.124.1')).toEqual(vendor)
    expect(certifiedLevel(loaded, 'codex', '0.125.0')).toBe('L1')
    expect(certifiedLevel(loaded, 'codex', null)).toBe('L1')
    expect(resolveCapability(loaded, 'codex', '0.124.1-preview')).toBeNull()
  })

  it('rejects tampered, swapped, and malformed records', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), 'live-caps-'))
    const report = await runCertifySuite('codex', { homeDir })
    const dataDir = join(homeDir, '.876', 'runtime')
    await saveCapabilityRecord(dataDir, capabilityFromCertify(report))
    const directory = join(dataDir, 'capabilities')
    const [filename] = await readdir(directory)
    if (!filename) throw new Error('expected signed capability record')
    const path = join(directory, filename)
    const signed = JSON.parse(await readFile(path, 'utf8'))
    // Tamper with the level: signature must fail.
    signed.record.level = 'L3'
    await writeFile(path, JSON.stringify(signed))
    expect(await loadCapabilityRecords(dataDir)).toEqual([
      { harness: 'codex', status: 'tampered' },
    ])
    expect(
      certifiedLevel(await loadCapabilityRecords(dataDir), 'codex', '1.0.0')
    ).toBe('L1')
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
