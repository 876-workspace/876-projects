import type { GuardHarness } from './adapters/types'

/**
 * Tool classification (§7.2). Unknown tools are mutating until proven
 * otherwise, so harness updates that ship new tools fail safe.
 */
export type ToolClass = 'control-plane' | 'read-only' | 'mutating' | 'spawn'

/** Exact Projects reads and repair diagnostics available while unadmitted. */
const SAFE_PROJECTS_OPERATIONS = new Set([
  'execution_runtime_state_get',
  'execution_runtime_guidance',
  'observer_status_get',
  'harness_sessions_get',
  'execution_context',
  'issue_brief',
  'run_tasks_list',
  'discussions_list',
  'discussion_posts_list',
  'record_attachments_list',
])

const PROJECTS_PREFIXES = [
  'mcp__876_projects__',
  'mcp__876-projects__',
  '876-mcp__876_projects__',
  '876-mcp__876-projects__',
  'mcp_876_projects_',
] as const

function isControlPlaneTool(toolName: string): boolean {
  if (toolName === '876_status' || toolName === '876_repair') return true
  return PROJECTS_PREFIXES.some(
    (prefix) =>
      toolName.startsWith(prefix) &&
      SAFE_PROJECTS_OPERATIONS.has(toolName.slice(prefix.length))
  )
}

/**
 * First-party tools reference: pure reads plus the todo/task planes, which
 * stay allowed during repair (soft obligation, never a gate).
 */
const CLAUDE_READ_ONLY = new Set([
  'Read',
  'Glob',
  'Grep',
  'LS',
  'LSP',
  'WebFetch',
  'WebSearch',
  'TodoWrite',
  'TaskCreate',
  'TaskUpdate',
  'TaskGet',
  'TaskList',
  'ReadMcpResourceTool',
  'ListMcpResourcesTool',
  'CronList',
  'ToolSearch',
  'AskUserQuestion',
])

const CODEX_READ_ONLY = new Set([
  // Native todo plane: always allowed, never a gate (§13.3).
  'update_plan',
])

const MUSE_READ_ONLY = new Set([
  // Native todo plane: always allowed, never a gate (§13.3).
  'write_todos',
])

/** Agent spawns subagents; Workflow orchestrates subagent fleets. */
const CLAUDE_SPAWN = new Set(['Agent', 'Workflow'])

const GEMINI_READ_ONLY = new Set([
  // Native todo plane: always allowed, never a gate (§13.3).
  'write_todos',
])

// Cursor native tool types (first-party hooks reference). Task spawns
// subagents; MCP:* tools classify mutating until proven otherwise.
const CURSOR_READ_ONLY = new Set(['Read', 'Grep'])
const CURSOR_SPAWN = new Set(['Task'])

export function classifyTool(
  harness: GuardHarness,
  toolName: string | null
): ToolClass {
  if (toolName === null) return 'mutating'
  if (isControlPlaneTool(toolName)) return 'control-plane'
  switch (harness) {
    case 'claude-code':
      if (CLAUDE_READ_ONLY.has(toolName)) return 'read-only'
      if (CLAUDE_SPAWN.has(toolName)) return 'spawn'
      return 'mutating'
    case 'codex':
      if (CODEX_READ_ONLY.has(toolName)) return 'read-only'
      // Codex/Muse spawn tool names stay [Verify]: unknown names classify
      // mutating (held while unadmitted), and reconciliation watches the
      // subagent paths the registry has not proven.
      return 'mutating'
    case 'muse-code':
      if (MUSE_READ_ONLY.has(toolName)) return 'read-only'
      return 'mutating'
    case 'gemini-cli':
      if (GEMINI_READ_ONLY.has(toolName)) return 'read-only'
      // Gemini tool names beyond the todo plane stay [Verify]: unknown
      // names classify mutating (held while unadmitted).
      return 'mutating'
    case 'cursor':
      if (CURSOR_READ_ONLY.has(toolName)) return 'read-only'
      if (CURSOR_SPAWN.has(toolName)) return 'spawn'
      return 'mutating'
    case 'copilot-cli':
      // PascalCase surface reports Claude tool names (first-party docs).
      if (CLAUDE_READ_ONLY.has(toolName)) return 'read-only'
      if (CLAUDE_SPAWN.has(toolName)) return 'spawn'
      return 'mutating'
  }
}
