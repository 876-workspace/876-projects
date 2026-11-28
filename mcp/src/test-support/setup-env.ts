import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll } from 'vitest'

/**
 * Keep every MCP test hermetic from the host machine's live harness session,
 * launcher environment variables, and `~/.876` state directory. Clearing these
 * before any test runs ensures `vi.unstubAllEnvs()` restores to the clean test
 * baseline instead of leaking ambient host values back into later tests, and
 * prevents session tests from overwriting an active harness session file.
 */
const HOST_ENV_VARS = [
  'PROJECTS_EXECUTION_ID',
  'PROJECTS_PARENT_EXECUTION_ID',
  'PROJECTS_CALLER_EXECUTION_ID',
  'PROJECTS_BRIEF_ID',
  'PROJECTS_PROJECT_ID',
  'PROJECTS_RUN_ID',
  'PROJECTS_ISSUE_ID',
  'PROJECTS_DELEGATION_TOKEN',
  'PROJECTS_MODEL',
  'PROJECTS_OFFLINE_EXECUTION_ID',
  'PROJECTS_PARENT_SESSION',
  'PROJECTS_WORKER_PROJECT_ID',
  'PROJECTS_WORKER_RUN_ID',
  'PROJECTS_WORKER_ISSUE_IDS',
  'PROJECTS_HARNESS_VERSION',
  'PROJECTS_MCP_BUILD_REVISION',
  'PROJECTS_CAPTURE_STATE_DIR',
  'INIT_CWD',
  'CLAUDECODE',
  'CLAUDE_PID',
  'CLAUDE_EFFORT',
  'CLAUDE_MODEL',
  'CLAUDE_SESSION_ID',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_MODEL',
  'CLAUDE_CODE_EFFORT',
  'CLAUDE_CONFIG_DIR',
  'CODEX_THREAD_ID',
  'CODEX_SESSION_ID',
  'CODEX_MODEL',
  'CODEX_REASONING_EFFORT',
  'CODEX_HOME',
  'ANTHROPIC_MODEL',
  'OPENAI_MODEL',
  'MUSE_SESSION_ID',
  'OPENCODE',
  'OPENCODE_SESSION_ID',
  'CURSOR_TRACE_ID',
  'GEMINI_SESSION_ID',
  'T3_THREAD_ID',
] as const

for (const name of HOST_ENV_VARS) {
  delete process.env[name]
}

const isolatedHome = mkdtempSync(join(tmpdir(), '876-mcp-test-home-'))
process.env.HOME = isolatedHome

afterAll(() => {
  rmSync(isolatedHome, { recursive: true, force: true })
})
