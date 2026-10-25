import { execFile } from 'node:child_process'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { parse } from 'smol-toml'

import { readTextFile } from '../harnesses/shared.js'
import type { HookHarness } from './hook-normalize.js'

const exec = promisify(execFile)
const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined

// Verified 2026-10-25: learn.chatgpt.com/docs/developer-settings.
// Config is a fallback; hook payload identity wins over configured defaults.
export async function readHookIdentity(
  harness: HookHarness,
  deps: { homeDir: string; env: Record<string, string | undefined> }
): Promise<{ model?: string; effort?: string; version?: string }> {
  const result: { model?: string; effort?: string; version?: string } = {}
  if (harness === 'claude-code') result.effort = text(deps.env.CLAUDE_EFFORT)
  if (harness === 'codex') {
    const config = await readTextFile(join(deps.env.CODEX_HOME ?? join(deps.homeDir, '.codex'), 'config.toml'))
    if (config) {
      const parsed = parse(config)
      result.model = text(parsed.model)
      result.effort = text(parsed.model_reasoning_effort)
    }
  }
  const binary = { 'claude-code': 'claude', codex: 'codex', opencode: 'opencode', 'gemini-cli': 'gemini', cursor: 'cursor' }[harness]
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
