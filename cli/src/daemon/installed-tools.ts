import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, stat } from 'node:fs/promises'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'

import type { InstalledTool } from '@876/projects'

export type { InstalledTool } from '@876/projects'

const execFileAsync = promisify(execFile)

const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g
const VERSION_PATTERN = /\d+(?:\.\d+)+/
const VERSION_TIMEOUT_MS = 3_000
const VERSION_MAX_BUFFER = 64 * 1024

/** Coding tool binaries probed on PATH, mapped to catalogue harness keys. */
export const INSTALLED_TOOL_PROBES = [
  { binary: 'claude', harnessKey: 'claude-code' },
  { binary: 'codex', harnessKey: 'codex-cli' },
  { binary: 'agy', harnessKey: 'antigravity' },
  { binary: 'gemini', harnessKey: 'gemini-cli' },
  { binary: 'opencode', harnessKey: 'opencode' },
  { binary: 'cline', harnessKey: 'cline' },
  { binary: 'grok', harnessKey: 'grok-build' },
  { binary: 't3', harnessKey: 't3-code' },
  { binary: 'cursor-agent', harnessKey: 'cursor' },
  { binary: 'copilot', harnessKey: 'github-copilot' },
  { binary: 'amp', harnessKey: 'amp' },
  { binary: 'aider', harnessKey: 'aider' },
  { binary: 'hermes', harnessKey: 'hermes-agent' },
] as const

export type ToolExecFile = (
  file: string,
  args: readonly string[],
  options: {
    timeout: number
    killSignal: NodeJS.Signals
    maxBuffer: number
    env: NodeJS.ProcessEnv
  }
) => Promise<{ stdout: string; stderr?: string }>

export type ProbeInstalledToolsDeps = {
  findBinary?: (
    binary: string,
    env: NodeJS.ProcessEnv
  ) => Promise<string | null> | string | null
  execFile?: ToolExecFile
}

const defaultExecFile: ToolExecFile = async (file, args, options) => {
  const result = await execFileAsync(file, [...args], {
    ...options,
    encoding: 'utf8',
  })
  return { stdout: result.stdout, stderr: result.stderr }
}

/** Resolves the first executable regular file for `binary` on `env.PATH`, without a shell. */
export async function findBinaryOnPath(
  binary: string,
  env: NodeJS.ProcessEnv
): Promise<string | null> {
  const rawPath = env.PATH ?? env.Path ?? ''
  if (!rawPath) return null
  for (const dir of rawPath.split(delimiter)) {
    if (!dir) continue
    const candidate = join(dir, binary)
    try {
      const info = await stat(candidate)
      if (!info.isFile()) continue
      await access(candidate, constants.X_OK)
      return candidate
    } catch {
      // Not present or not executable in this PATH directory.
    }
  }
  return null
}

/** Extracts the first dotted numeric version on the first non-empty line, or null. */
export function parseToolVersion(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== 'string') return null
  const firstLine = raw
    .replace(ANSI_ESCAPE, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
  if (!firstLine) return null
  const match = VERSION_PATTERN.exec(firstLine)
  return match ? match[0].slice(0, 100) : null
}

/** Returns a deterministically sorted copy of installed tools. */
export function sortInstalledTools(
  tools: readonly InstalledTool[]
): InstalledTool[] {
  return [...tools].sort((a, b) =>
    a.harnessKey < b.harnessKey
      ? -1
      : a.harnessKey > b.harnessKey
        ? 1
        : a.binary < b.binary
          ? -1
          : a.binary > b.binary
            ? 1
            : a.path < b.path
              ? -1
              : a.path > b.path
                ? 1
                : 0
  )
}

/** Stable signature for change detection across heartbeats. */
export function installedToolsSignature(
  tools: readonly InstalledTool[]
): string {
  return JSON.stringify(sortInstalledTools(tools))
}

/** Probes known coding tools on PATH and collects each binary's version via `--version`. */
export async function probeInstalledTools(
  env: NodeJS.ProcessEnv = process.env,
  deps: ProbeInstalledToolsDeps = {}
): Promise<InstalledTool[]> {
  const findBinary = deps.findBinary ?? findBinaryOnPath
  const runExecFile = deps.execFile ?? defaultExecFile
  const found: { harnessKey: string; binary: string; path: string }[] = []

  for (const spec of INSTALLED_TOOL_PROBES) {
    const resolved = await Promise.resolve(findBinary(spec.binary, env)).catch(
      () => null
    )
    if (resolved) {
      found.push({
        harnessKey: spec.harnessKey,
        binary: spec.binary,
        path: resolved,
      })
    }
  }

  const results: InstalledTool[] = []
  const concurrency = 4
  for (let i = 0; i < found.length; i += concurrency) {
    const batch = found.slice(i, i + concurrency)
    const probed = await Promise.all(
      batch.map(async (item): Promise<InstalledTool> => {
        let version: string | null = null
        try {
          const output = await runExecFile(item.path, ['--version'], {
            timeout: VERSION_TIMEOUT_MS,
            killSignal: 'SIGKILL',
            maxBuffer: VERSION_MAX_BUFFER,
            env,
          })
          version =
            parseToolVersion(output.stdout) ?? parseToolVersion(output.stderr)
        } catch {
          version = null
        }
        return {
          harnessKey: item.harnessKey,
          binary: item.binary,
          path: item.path,
          version,
        }
      })
    )
    results.push(...probed)
  }

  return sortInstalledTools(results)
}
