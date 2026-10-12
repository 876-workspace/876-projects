import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'

import {
  CANONICAL_PROJECTS_MCP,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
import type { HarnessId } from './harness.js'

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

export function canonicalEntry(opencode: boolean): Record<string, unknown> {
  return opencode
    ? {
        type: 'local',
        command: [
          CANONICAL_PROJECTS_MCP.command,
          ...CANONICAL_PROJECTS_MCP.args,
        ],
        enabled: true,
      }
    : {
        command: CANONICAL_PROJECTS_MCP.command,
        args: [...CANONICAL_PROJECTS_MCP.args],
      }
}

export function entryMatchesCanonical(
  entry: unknown,
  opencode: boolean
): boolean {
  const value = record(entry)
  if (!value || value.enabled === false || value.disabled === true) return false
  const desired = canonicalEntry(opencode)
  return opencode
    ? value.type === 'local' &&
        JSON.stringify(value.command) === JSON.stringify(desired.command)
    : value.command === desired.command &&
        JSON.stringify(value.args) === JSON.stringify(desired.args)
}

export function registrationStatus(
  text: string,
  harness: HarnessId
): 'registered' | 'missing' | 'unreadable' {
  let parsed: unknown
  try {
    if (harness === 'codex') parsed = parseToml(text)
    else if (harness === 'opencode') {
      const errors: ParseError[] = []
      parsed = parseJsonc(text, errors, { allowTrailingComma: true })
      if (errors.length > 0) return 'unreadable'
    } else parsed = JSON.parse(text)
  } catch {
    return 'unreadable'
  }
  const config = record(parsed)
  if (!config) return 'unreadable'
  const key =
    harness === 'codex'
      ? 'mcp_servers'
      : harness === 'opencode'
        ? 'mcp'
        : 'mcpServers'
  const entry = record(config[key])?.[PROJECTS_MCP_SERVER_NAME]
  return entryMatchesCanonical(entry, harness === 'opencode')
    ? 'registered'
    : 'missing'
}
