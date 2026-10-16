import { mkdtemp, writeFile, chmod } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  companionHarness,
  findHarnessProcess,
  findOnPath,
  observerRecipe,
} from './attach'

describe('findHarnessProcess', () => {
  // Walk tests use a fake process table: the real test ancestry may itself
  // run under a harness (muse, codex, claude), so only the spawned-child
  // positive below touches /proc — and it matches before reaching any
  // real ancestor.
  function fakeTable(
    entries: Record<number, { comm: string; ppid: number; startedAt: string }>
  ) {
    return async (pid: number) => entries[pid] ?? null
  }

  it('matches a harness-named process in the tree', async () => {
    const { spawn } = await import('node:child_process')
    const { symlink } = await import('node:fs/promises')
    const dir = await mkdtemp(join(tmpdir(), 'live-ancestry-'))
    const harnessLink = join(dir, 'codex')
    await symlink(process.execPath, harnessLink)
    const child = spawn(harnessLink, ['-e', 'setTimeout(() => {}, 15000)'], {
      stdio: 'ignore',
    })
    try {
      await expect(
        findHarnessProcess('codex', child.pid ?? 0)
      ).resolves.toMatchObject({ pid: child.pid })
    } finally {
      child.kill('SIGKILL')
    }
  })

  it('finds nothing when no ancestor is a harness', async () => {
    const readStat = fakeTable({
      100: { comm: 'node', ppid: 90, startedAt: '100' },
      90: { comm: 'bash', ppid: 1, startedAt: '90' },
    })
    await expect(
      findHarnessProcess('codex', 100, 'linux', readStat)
    ).resolves.toBeNull()
    await expect(
      findHarnessProcess('muse-code', 100, 'linux', readStat)
    ).resolves.toBeNull()
  })

  it('matches versioned harness binaries up the tree', async () => {
    const readStat = fakeTable({
      100: { comm: '876-guard', ppid: 90, startedAt: '100' },
      90: { comm: 'muse-1.2.3', ppid: 80, startedAt: '90' },
      80: { comm: 'bash', ppid: 1, startedAt: '80' },
    })
    await expect(
      findHarnessProcess('muse-code', 100, 'linux', readStat)
    ).resolves.toEqual({ pid: 90, comm: 'muse-1.2.3', startedAt: '90' })
  })

  it('supports the observed harness process families', async () => {
    for (const [harness, comm] of [
      ['claude-code', 'claude'],
      ['gemini', 'gemini'],
      ['cursor', 'cursor'],
      ['copilot', 'copilot'],
    ]) {
      const readStat = fakeTable({
        100: { comm: '876-guard', ppid: 90, startedAt: '100' },
        90: { comm, ppid: 1, startedAt: '90' },
      })
      await expect(
        findHarnessProcess(harness, 100, 'linux', readStat)
      ).resolves.toEqual({ pid: 90, comm, startedAt: '90' })
    }
  })

  it('stops at missing entries and self-parent loops', async () => {
    const missing = fakeTable({
      100: { comm: 'node', ppid: 90, startedAt: '100' },
    })
    await expect(
      findHarnessProcess('codex', 100, 'linux', missing)
    ).resolves.toBeNull()
    const loop = fakeTable({
      100: { comm: 'node', ppid: 100, startedAt: '100' },
    })
    await expect(
      findHarnessProcess('codex', 100, 'linux', loop)
    ).resolves.toBeNull()
  })

  it('rejects invalid pids and unknown harnesses', async () => {
    await expect(findHarnessProcess('codex', 0)).resolves.toBeNull()
    await expect(findHarnessProcess('codex', -5)).resolves.toBeNull()
    await expect(findHarnessProcess('nope', process.pid)).resolves.toBeNull()
  })

  it('returns null off Linux', async () => {
    await expect(
      findHarnessProcess('codex', process.pid, 'darwin')
    ).resolves.toBeNull()
    await expect(
      findHarnessProcess('codex', process.pid, 'win32')
    ).resolves.toBeNull()
  })
})

describe('findOnPath', () => {
  it('resolves executables and skips the rest', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'live-path-'))
    const binary = join(dir, 'my-bin')
    await writeFile(binary, '#!/bin/sh\n')
    await chmod(binary, 0o755)
    await writeFile(join(dir, 'plain.txt'), 'x')
    await expect(findOnPath('my-bin', dir)).resolves.toBe(binary)
    await expect(findOnPath('plain.txt', dir)).resolves.toBeNull()
    await expect(findOnPath('missing', dir)).resolves.toBeNull()
    await expect(findOnPath('my-bin', '')).resolves.toBeNull()
  })
})

describe('observer recipes', () => {
  it('maps companion-supported harnesses', () => {
    expect(companionHarness('codex')).toBe('codex')
    expect(companionHarness('muse-code')).toBe('muse')
    expect(companionHarness('claude-code')).toBeNull()
  })

  it('builds the companion argv', () => {
    expect(
      observerRecipe(
        '/usr/bin/876-projects-presence',
        'codex',
        '/tmp/r.jsonl',
        4242
      )
    ).toEqual([
      '/usr/bin/876-projects-presence',
      '--native-session',
      'codex',
      '/tmp/r.jsonl',
      '4242',
    ])
  })
})
