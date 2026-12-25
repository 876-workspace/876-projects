import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { ProcessIO } from '@876/projects/agent-lineage'
import {
  discoverClientIdentity,
  findHarnessAncestor,
  parseCmdlineFlags,
  readClaudeTranscriptModel,
} from './client-identity.js'

const tempDirs: string[] = []
function makeHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'mcp-identity-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('client identity discovery', () => {
  it('parses model, effort, and config overrides from command lines', () => {
    expect(
      parseCmdlineFlags([
        'claude.exe',
        '--output-format',
        'stream-json',
        '--model',
        'claude-opus-5-5',
        '--effort=low',
      ])
    ).toEqual({
      model: 'claude-opus-5-5',
      reasoningEffort: 'low',
    })

    expect(
      parseCmdlineFlags([
        'codex',
        '-m',
        'gpt-5.4',
        '-c',
        'model_reasoning_effort="high"',
        '--',
        '--model',
        'ignored',
      ])
    ).toEqual({
      model: 'gpt-5.4',
      reasoningEffort: 'high',
    })
  })

  it('finds claude.exe and codex ancestors on Linux /proc with model flags', async () => {
    const io: ProcessIO = {
      platform: 'linux',
      exec: async () => '',
      readFile: async (path) => {
        if (path === '/proc/200/stat') return '200 (node) S 100 0 0 0'
        if (path === '/proc/200/cmdline') return 'node\0mcp-server.js'
        if (path === '/proc/100/stat') return '100 (claude.exe) S 1 0 0 0'
        if (path === '/proc/100/cmdline')
          return 'claude.exe\0--model\0claude-opus-5-5\0--effort\0medium\0'
        throw new Error('ENOENT')
      },
    }

    await expect(findHarnessAncestor(200, undefined, io)).resolves.toEqual({
      pid: 100,
      harnessKey: 'claude-code',
      harness: 'claude-code',
      model: 'claude-opus-5-5',
      reasoningEffort: 'medium',
    })
    await expect(findHarnessAncestor(200, 'codex', io)).resolves.toBeNull()
  })

  it('prefers transcript model over settings and reads latest assistant model', async () => {
    const homeDir = makeHome()
    const claudeDir = join(homeDir, '.claude')
    const projectDir = join(claudeDir, 'projects', '-root-work')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(
      join(claudeDir, 'settings.json'),
      JSON.stringify({ model: 'claude-sonnet-4', effortLevel: 'low' })
    )
    writeFileSync(
      join(projectDir, 'native-123.jsonl'),
      [
        JSON.stringify({ type: 'user', message: { role: 'user' } }),
        JSON.stringify({
          type: 'assistant',
          message: { model: '<synthetic>' },
        }),
        JSON.stringify({
          type: 'assistant',
          message: { model: 'claude-opus-4-6' },
        }),
      ].join('\n')
    )

    await expect(
      readClaudeTranscriptModel(claudeDir, 'native-123')
    ).resolves.toBe('claude-opus-4-6')

    const discovered = await discoverClientIdentity({
      env: { CLAUDECODE: '1' },
      homeDir,
      nativeId: 'native-123',
      io: {
        platform: 'linux',
        exec: async () => '',
        readFile: async () => {
          throw new Error('no proc')
        },
      },
    })
    expect(discovered).toEqual({
      harness: 'claude-code',
      model: 'claude-opus-4-6',
      reasoningEffort: 'low',
    })
  })

  it('ignores sidechain assistant entries and tool payloads containing model aliases', async () => {
    const homeDir = makeHome()
    const claudeDir = join(homeDir, '.claude')
    const projectDir = join(claudeDir, 'projects', '-root-work')
    mkdirSync(projectDir, { recursive: true })
    writeFileSync(
      join(projectDir, 'native-opus.jsonl'),
      [
        JSON.stringify({
          type: 'assistant',
          message: {
            role: 'assistant',
            model: 'claude-opus-5-5',
            content: [
              {
                type: 'tool_use',
                name: 'Agent',
                input: { model: 'sonnet', description: 'Explore repo' },
              },
            ],
          },
        }),
        JSON.stringify({
          type: 'assistant',
          isSidechain: true,
          message: { role: 'assistant', model: 'sonnet' },
        }),
        JSON.stringify({
          type: 'progress',
          model: 'sonnet',
          message: { model: 'sonnet' },
        }),
        JSON.stringify({
          type: 'user',
          message: {
            role: 'user',
            content: [{ type: 'tool_result', content: '{"model":"sonnet"}' }],
          },
        }),
      ].join('\n')
    )

    await expect(
      readClaudeTranscriptModel(claudeDir, 'native-opus')
    ).resolves.toBe('claude-opus-5-5')
  })

  it('rejects traversal characters in nativeId for transcript lookup', async () => {
    const homeDir = makeHome()
    await expect(
      readClaudeTranscriptModel(join(homeDir, '.claude'), '../secret')
    ).resolves.toBeUndefined()
  })

  it('discovers codex config.toml model and reasoning effort', async () => {
    const homeDir = makeHome()
    const codexDir = join(homeDir, '.codex')
    mkdirSync(codexDir, { recursive: true })
    writeFileSync(
      join(codexDir, 'config.toml'),
      [
        'model = "gpt-5.4" # default',
        'model_reasoning_effort = "high"',
        '[projects."/workspace/repo"]',
        'model = "ignored-section-value"',
      ].join('\n')
    )

    const discovered = await discoverClientIdentity({
      clientInfo: { name: 'Codex CLI', version: '0.99.0' },
      env: {},
      homeDir,
      io: {
        platform: 'linux',
        exec: async () => '',
        readFile: async () => {
          throw new Error('no proc')
        },
      },
    })
    expect(discovered).toEqual({
      observedHarness: 'codex-cli',
      observedVersion: '0.99.0',
      harness: 'codex-cli',
      harnessVersion: '0.99.0',
      model: 'gpt-5.4',
      reasoningEffort: 'high',
    })
  })

  it('recovers claude-code identity from envelope clientInfo + env + claude.exe cmdline', async () => {
    const homeDir = makeHome()
    const io: ProcessIO = {
      platform: 'linux',
      exec: async () => '',
      readFile: async (path) => {
        if (path === '/proc/55/stat') return '55 (claude.exe) S 1 0 0 0'
        if (path === '/proc/55/cmdline')
          return 'claude.exe\0--model\0claude-opus-5-5\0--effort\0low'
        throw new Error('ENOENT')
      },
    }

    const discovered = await discoverClientIdentity({
      clientInfo: { name: 'claude-code', version: '2.1.0' },
      env: { CLAUDE_CODE_SESSION_ID: 'sess_cloud_1' },
      homeDir,
      startPid: 55,
      io,
    })
    expect(discovered).toEqual({
      observedHarness: 'claude-code',
      observedVersion: '2.1.0',
      harness: 'claude-code',
      harnessVersion: '2.1.0',
      model: 'claude-opus-5-5',
      reasoningEffort: 'low',
      pid: 55,
    })
  })
})
