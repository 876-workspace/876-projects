import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  findBinaryOnPath,
  INSTALLED_TOOL_PROBES,
  installedToolsSignature,
  parseToolVersion,
  probeInstalledTools,
  type ToolExecFile,
} from './installed-tools.js'

const dirs: string[] = []

afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await rm(dir, { recursive: true, force: true })
  }
})

describe('installed-tools prober', () => {
  it('maps found binaries to catalogue harness keys with parsed versions, null when unversioned or timed out, and omits missing binaries', async () => {
    const paths: Record<string, string> = {
      claude: '/usr/local/bin/claude',
      codex: '/opt/bin/codex',
      agy: '/usr/local/bin/agy',
      grok: '/usr/local/bin/grok',
      hermes: '/usr/local/bin/hermes',
      t3: '/usr/local/bin/t3',
    }
    const findBinary = vi.fn(async (binary: string) => paths[binary] ?? null)
    const execFile = vi.fn<ToolExecFile>(async (file, args, options) => {
      expect(args).toEqual(['--version'])
      expect(options.timeout).toBe(3_000)
      expect(options.killSignal).toBe('SIGKILL')
      switch (file) {
        case '/usr/local/bin/claude':
          return { stdout: '2.1.337 (Claude Code)\nextra 9.9.9\n' }
        case '/opt/bin/codex':
          return { stdout: 'codex-cli 0.169.0\n' }
        case '/usr/local/bin/agy':
          return { stdout: 'agy dev build\n1.5.25\n' }
        case '/usr/local/bin/grok':
          throw Object.assign(new Error('Command timed out'), {
            killed: true,
            signal: 'SIGKILL',
          })
        case '/usr/local/bin/hermes':
          return { stdout: '', stderr: 'hermes v0.4.2\n' }
        case '/usr/local/bin/t3':
          return { stdout: 't3 v0.1.14\n' }
        default:
          throw new Error(`unexpected binary ${file}`)
      }
    })

    const env: NodeJS.ProcessEnv = { PATH: '/usr/local/bin:/opt/bin' }
    const tools = await probeInstalledTools(env, { findBinary, execFile })

    expect(findBinary).toHaveBeenCalledTimes(INSTALLED_TOOL_PROBES.length)
    expect(execFile).toHaveBeenCalledTimes(6)
    expect(tools).toEqual([
      {
        harnessKey: 'antigravity',
        binary: 'agy',
        path: '/usr/local/bin/agy',
        version: null,
      },
      {
        harnessKey: 'claude-code',
        binary: 'claude',
        path: '/usr/local/bin/claude',
        version: '2.1.337',
      },
      {
        harnessKey: 'codex-cli',
        binary: 'codex',
        path: '/opt/bin/codex',
        version: '0.169.0',
      },
      {
        harnessKey: 'grok-build',
        binary: 'grok',
        path: '/usr/local/bin/grok',
        version: null,
      },
      {
        harnessKey: 'hermes-agent',
        binary: 'hermes',
        path: '/usr/local/bin/hermes',
        version: '0.4.2',
      },
      {
        harnessKey: 't3-code',
        binary: 't3',
        path: '/usr/local/bin/t3',
        version: '0.1.14',
      },
    ])
  })

  it('returns an empty list when no binaries are found on PATH', async () => {
    const execFile = vi.fn<ToolExecFile>()
    const tools = await probeInstalledTools(
      { PATH: '' },
      { findBinary: () => null, execFile }
    )
    expect(tools).toEqual([])
    expect(execFile).not.toHaveBeenCalled()
  })

  it('extracts only the first dotted version from the first non-empty line', () => {
    expect(parseToolVersion('claude 2.1.42 (Claude Code)')).toBe('2.1.42')
    expect(parseToolVersion('\u001b[32mcodex v0.12.3-beta.1\u001b[0m')).toBe(
      '0.12.3'
    )
    expect(parseToolVersion('no version here\n1.2.3')).toBeNull()
    expect(parseToolVersion('v2')).toBeNull()
    expect(parseToolVersion('   \n  ')).toBeNull()
    expect(parseToolVersion(null)).toBeNull()
  })

  it('produces an order-independent signature', () => {
    const a = {
      harnessKey: 'claude-code',
      binary: 'claude',
      path: '/bin/claude',
      version: '2.1.0',
    }
    const b = {
      harnessKey: 'codex-cli',
      binary: 'codex',
      path: '/bin/codex',
      version: '0.1.0',
    }
    expect(installedToolsSignature([a, b])).toBe(
      installedToolsSignature([b, a])
    )
  })

  it('findBinaryOnPath resolves executable regular files and skips directories and non-executables', async () => {
    const root = await mkdtemp(join(tmpdir(), '876-installed-tools-'))
    dirs.push(root)
    const first = join(root, 'first')
    const second = join(root, 'second')
    await mkdir(first)
    await mkdir(second)
    // Directory named `claude` in first PATH dir must be skipped.
    await mkdir(join(first, 'claude'))
    // Non-executable file named `codex` in first PATH dir must be skipped.
    await writeFile(join(first, 'codex'), '#!/bin/sh\n', { mode: 0o644 })
    await chmod(join(first, 'codex'), 0o644)
    // Executable binaries in second PATH dir.
    const claudeBin = join(second, 'claude')
    const codexBin = join(second, 'codex')
    await writeFile(claudeBin, '#!/bin/sh\necho 2.1.0\n')
    await chmod(claudeBin, 0o755)
    await writeFile(codexBin, '#!/bin/sh\necho 0.1.0\n')
    await chmod(codexBin, 0o755)

    const env = { PATH: `${first}${delimiter}${second}` }
    expect(await findBinaryOnPath('claude', env)).toBe(claudeBin)
    expect(await findBinaryOnPath('codex', env)).toBe(codexBin)
    expect(await findBinaryOnPath('missing', env)).toBeNull()
  })
})
