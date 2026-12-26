import { accessSync, constants, existsSync } from 'node:fs'
import { basename, isAbsolute } from 'node:path'

import { parse as parseJsonc, type ParseError } from 'jsonc-parser'
import { parse as parseToml } from 'smol-toml'
import { parse as parseYaml } from 'yaml'
import { HARNESS_LAUNCH_PROFILES } from '@876/projects/ai-catalog/seed'

import {
  CANONICAL_PROJECTS_MCP,
  findOnPath,
  wrapperLaunchProblem,
  PROJECTS_MCP_SERVER_NAME,
} from './canonical.js'
import type { HarnessId } from './harness.js'

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** Where a harness keeps its servers map: nested for opencode v2, else the top-level key. */
export function mcpKeyPath(profile: {
  key: string
  keyPath?: string[] | undefined
}): string[] {
  return profile.keyPath ?? [profile.key]
}

export function readPath(root: unknown, path: string[]): unknown {
  let value = root
  for (const part of path) value = record(value)?.[part]
  return value
}

export function canonicalEntry(opencode: boolean): Record<string, unknown> {
  return opencode
    ? {
        type: 'local',
        command: [
          CANONICAL_PROJECTS_MCP.command,
          ...CANONICAL_PROJECTS_MCP.args,
        ],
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

const PACKAGE_MANAGERS = new Set(['pnpm', 'npm', 'yarn', 'bun'])

/**
 * Why an enabled entry cannot launch from an arbitrary working directory,
 * or `null` when it can. Harnesses spawn MCP servers in whatever folder the
 * session opened, so a workspace script (`pnpm --filter … mcp`) or a
 * vanished binary fails with no visible error.
 */
export function entryLaunchProblem(
  entry: unknown,
  opencode: boolean
): string | null {
  const value = record(entry)
  if (!value) return 'entry is not an object'
  const argv = (
    opencode
      ? Array.isArray(value.command)
        ? (value.command as unknown[])
        : []
      : [value.command, ...(Array.isArray(value.args) ? value.args : [])]
  ).filter((part): part is string => typeof part === 'string')
  const [command, ...args] = argv
  if (!command) return 'entry has no command'
  if (isAbsolute(command)) {
    try {
      accessSync(command, constants.X_OK)
    } catch {
      return `${command} does not exist or is not executable`
    }
  } else if (PACKAGE_MANAGERS.has(basename(command))) {
    if (!['dlx', 'exec', 'x'].includes(args[0] ?? ''))
      return `\`${argv.join(' ')}\` only works inside the 876 Projects checkout`
  } else if (command !== 'npx' && !findOnPath(command)) {
    return `${command} is not on PATH`
  }
  const problem = wrapperLaunchProblem(command)
  if (problem) return problem
  const script = args.find((arg) => /\.[cm]?js$/.test(arg))
  if (script && (!isAbsolute(script) || !existsSync(script)))
    return `${script} does not exist`
  return null
}

export type RegistrationState =
  'registered' | 'broken' | 'missing' | 'unreadable'

/**
 * `registered` when the entry is the canonical launch or any other launch
 * that works from every directory (a custom launcher is respected);
 * `broken` when an enabled entry cannot launch; `missing` when absent or
 * disabled.
 */
export function entryState(
  entry: unknown,
  opencode: boolean
): Exclude<RegistrationState, 'unreadable'> {
  const value = record(entry)
  if (!value || value.enabled === false || value.disabled === true)
    return 'missing'
  if (entryMatchesCanonical(entry, opencode)) return 'registered'
  return entryLaunchProblem(entry, opencode) === null ? 'registered' : 'broken'
}

export function registrationStatus(
  text: string,
  harness: HarnessId
): RegistrationState {
  const profile = HARNESS_LAUNCH_PROFILES[harness].mcp
  if (!profile) return 'missing'
  let parsed: unknown
  try {
    if (profile.format === 'toml') parsed = parseToml(text)
    else if (profile.format === 'yaml') parsed = parseYaml(text) ?? {}
    else if (profile.format === 'jsonc') {
      const errors: ParseError[] = []
      parsed = parseJsonc(text, errors, { allowTrailingComma: true })
      if (errors.length > 0) return 'unreadable'
    } else parsed = JSON.parse(text)
  } catch {
    return 'unreadable'
  }
  const config = record(parsed)
  if (!config) return 'unreadable'
  if (profile.forbiddenKeys?.some((key) => key in config)) return 'unreadable'
  const entry = record(readPath(config, mcpKeyPath(profile)))?.[
    profile.serverName ?? PROJECTS_MCP_SERVER_NAME
  ]
  return entryState(entry, profile.entry === 'opencode')
}
