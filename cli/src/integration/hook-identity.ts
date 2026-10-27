import { execFile } from 'node:child_process'
import { open } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { parse } from 'smol-toml'

import { readTextFile } from '../harnesses/shared.js'
import type { HookHarness } from './hook-normalize.js'

const exec = promisify(execFile)
const text = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined

/**
 * The model the harness last answered with, read from the tail of its session
 * transcript. Claude Code and Codex record the exact model id on every turn,
 * while hook payloads often omit it; synthetic entries (`<synthetic>`) are
 * skipped, and an unreadable transcript yields nothing rather than a guess.
 */
export async function transcriptModel(
  path: string | undefined
): Promise<string | undefined> {
  if (!path) return undefined
  try {
    const handle = await open(path, 'r')
    try {
      const { size } = await handle.stat()
      const length = Math.min(size, 64 * 1024)
      const buffer = Buffer.alloc(length)
      await handle.read(buffer, 0, length, size - length)
      const matches = buffer
        .toString('utf8')
        .matchAll(/"model"\s*:\s*"([^"<>\s]{2,120})"/g)
      return [...matches].at(-1)?.[1]
    } finally {
      await handle.close()
    }
  } catch {
    return undefined
  }
}

// Verified 2026-10-25: learn.chatgpt.com/docs/developer-settings.
// Config is a fallback; hook payload identity wins over configured defaults.
export async function readHookIdentity(
  harness: HookHarness,
  deps: { homeDir: string; env: Record<string, string | undefined> }
): Promise<{ model?: string; effort?: string; version?: string }> {
  const result: { model?: string; effort?: string; version?: string } = {}
  if (harness === 'claude-code') result.effort = text(deps.env.CLAUDE_EFFORT)
  if (harness === 'codex') {
    const config = await readTextFile(
      join(deps.env.CODEX_HOME ?? join(deps.homeDir, '.codex'), 'config.toml')
    )
    if (config) {
      const parsed = parse(config)
      result.model = text(parsed.model)
      result.effort = text(parsed.model_reasoning_effort)
    }
  }
  const binary = {
    'claude-code': 'claude',
    codex: 'codex',
    opencode: 'opencode',
    agy: 'agy',
    gemini: 'gemini',
    cursor: 'cursor',
  }[harness]
  try {
    const { stdout } = await exec(binary, ['--version'], {
      timeout: 300,
      maxBuffer: 4096,
      env: deps.env,
    })
    result.version = stdout.match(/\b\d+\.\d+\.\d+(?:[-+][\w.-]+)?\b/)?.[0]
  } catch {
    // A missing executable/version must not prevent the session from appearing.
  }
  return result
}
