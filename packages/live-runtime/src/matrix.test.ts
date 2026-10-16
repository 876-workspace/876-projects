import { describe, expect, it } from 'vitest'
import {
  buildSupportMatrix,
  guardHarnessList,
  renderMatrixJson,
  renderMatrixMarkdown,
  renderMatrixText,
} from './matrix'
import type { LoadedCapability } from './capabilities'

const certified: LoadedCapability = {
  harness: 'codex',
  status: 'certified',
  record: {
    harness: 'codex',
    versionRange: '>=0.124',
    guard: {
      kind: 'hook-command',
      failClosed: true,
      coversSubagents: 'unknown',
      coversHostedTools: 'no',
      adminLock: 'managed',
    },
    todo: { tool: 'update_plan', mirror: 'hook' },
    level: 'L2',
    certifiedAt: 1792123456,
    suiteVersion: '1.3.0',
    provenance: 'fake-harness-suite',
  },
}

describe('support matrix', () => {
  it('covers all fifteen harnesses in stable order', () => {
    const rows = buildSupportMatrix([certified])
    expect(rows.map((row) => row.harness)).toEqual([
      'claude-code',
      'codex',
      'muse-code',
      'gemini-cli',
      'cursor',
      'copilot-cli',
      'opencode',
      'cline',
      'windsurf',
      'kiro',
      'droid',
      'augment',
      'amp',
      'aider',
      'continue',
    ])
  })

  it('renders certified facts from the registry record', () => {
    const row = buildSupportMatrix([certified]).find(
      (candidate) => candidate.harness === 'codex'
    )
    expect(row).toMatchObject({
      level: 'L2',
      status: 'certified',
      versionRange: '>=0.124',
      failClosed: 'yes',
      coversHostedTools: 'no',
      todoTool: 'update_plan',
      suiteVersion: '1.3.0',
      note: null,
    })
  })

  it('downgrades missing records to disclosed L1', () => {
    const row = buildSupportMatrix([certified]).find(
      (candidate) => candidate.harness === 'cursor'
    )
    expect(row).toMatchObject({ level: 'L1', status: 'uncertified' })
    expect(row?.note).toContain('no certified record')
    // Static read-only facts still render.
    expect(row?.guardKind).toBe('hook-command')
  })

  it('downgrades tampered and unparseable records to L1 with notes', () => {
    const rows = buildSupportMatrix([
      { harness: 'codex', status: 'tampered' },
      { harness: 'cursor', status: 'unparseable' },
    ])
    const codex = rows.find((row) => row.harness === 'codex')
    const cursor = rows.find((row) => row.harness === 'cursor')
    expect(codex).toMatchObject({ level: 'L1', status: 'tampered' })
    expect(codex?.note).toContain('signature')
    expect(cursor).toMatchObject({ level: 'L1', status: 'unparseable' })
  })

  it('pins unguarded harnesses to L1 by construction', () => {
    const rows = buildSupportMatrix([])
    const opencode = rows.find((row) => row.harness === 'opencode')
    expect(opencode).toMatchObject({
      level: 'L1',
      guardKind: 'none',
      todoMirror: 'plugin-event',
    })
    expect(opencode?.note).toContain('no command-hook transport')
  })

  it('pins the long tail and hookless harnesses to L1 with reasons', () => {
    const rows = buildSupportMatrix([])
    for (const harness of [
      'windsurf',
      'kiro',
      'droid',
      'augment',
      'amp',
      'aider',
      'continue',
    ]) {
      const row = rows.find((candidate) => candidate.harness === harness)
      expect(row).toMatchObject({ level: 'L1', guardKind: 'none' })
      expect(row?.note).toBeTruthy()
    }
    const windsurf = rows.find((row) => row.harness === 'windsurf')
    expect(windsurf?.note).toContain('unverified')
    const aider = rows.find((row) => row.harness === 'aider')
    expect(aider?.note).toContain('no hook interface')
  })

  it('renders text, json, and stable markdown', () => {
    const rows = buildSupportMatrix([certified])
    const text = renderMatrixText(rows)
    expect(text).toContain('Harness')
    expect(text).toContain('codex')
    expect(JSON.parse(renderMatrixJson(rows))).toHaveLength(15)
    const markdown = renderMatrixMarkdown(rows)
    expect(markdown).toContain('| Harness |')
    expect(markdown).toContain('| codex | >=0.124 | L2 | certified |')
    // Volatile timestamps stay out of the checked-in doc.
    expect(markdown).not.toContain('1792123456')
  })

  it('lists the six guard harnesses for batch certification', () => {
    expect(guardHarnessList()).toEqual([
      'claude-code',
      'codex',
      'muse-code',
      'gemini-cli',
      'cursor',
      'copilot-cli',
    ])
  })
})
