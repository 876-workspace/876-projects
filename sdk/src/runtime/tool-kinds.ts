/**
 * Tool-kind refinement for flight-recorder items (§16.1). Adapters
 * report every tool invocation as tool.started with a toolName; the
 * recorder refines a few well-known names into command/edit/mcp_call
 * items so timelines read naturally. Only observed harness
 * vocabularies are tabled — anything else stays tool_call rather
 * than guessing.
 *
 * Observed vocabularies: muse (bash/edit_file/write_file/read_file),
 * opencode (bash/read/edit/glob/grep/write/task), cline
 * (run_commands/read_files/editor/search_codebase).
 */
export const COMMAND_TOOLS: Record<string, ReadonlySet<string>> = {
  'muse-code': new Set(['bash']),
  opencode: new Set(['bash']),
  cline: new Set(['run_commands']),
}

export const EDIT_TOOLS: Record<string, ReadonlySet<string>> = {
  'muse-code': new Set(['edit_file', 'write_file']),
  opencode: new Set(['edit', 'write']),
  cline: new Set(['editor']),
}

export type RefinedToolKind = 'tool_call' | 'command' | 'edit' | 'mcp_call'

export function refineToolKind(
  harnessKey: string,
  toolName: string | null
): RefinedToolKind {
  if (toolName === null || toolName.length === 0) return 'tool_call'
  if (toolName.startsWith('mcp__')) return 'mcp_call'
  if (COMMAND_TOOLS[harnessKey]?.has(toolName)) return 'command'
  if (EDIT_TOOLS[harnessKey]?.has(toolName)) return 'edit'
  return 'tool_call'
}
