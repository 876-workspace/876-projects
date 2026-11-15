import { execFile } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import type { T3LinkedEnvironment } from '@876/projects'

const execFileAsync = promisify(execFile)

/** T3 Code CLI/server versions verified against this integration. */
export const TESTED_T3_VERSIONS = ['0.1.6'] as const

const ANSI_ESCAPE = /\u001b\[[0-9;]*m/g
const SEMVER_PATTERN = /(?:^|[^\d.])v?(\d+\.\d+\.\d+(?:-[A-Za-z0-9.]+)?)\b/i
const UUID_PATTERN =
  /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i
const STATUS_WORDS =
  /^(?:online|offline|connected|disconnected|linked|unlinked|active|inactive|ready|unavailable|unknown|degraded)$/i
const SKIP_ID_WORDS = new Set([
  'none',
  'null',
  'n/a',
  'unknown',
  'unavailable',
  'unconfigured',
  'not',
  'no',
  'error',
  'warning',
  'usage',
  'id',
  'environment',
  'environments',
])

export type T3ProbeResult = {
  t3EnvironmentId: string | null
  t3Version: string | null
  t3LinkedEnvironments: T3LinkedEnvironment[]
}

export type T3Exec = (args: string[]) => Promise<string>

const execBinary = (binary: string, args: string[]) =>
  execFileAsync(binary, args, {
    timeout: 5000,
    killSignal: 'SIGKILL',
    maxBuffer: 256 * 1024,
  })

const defaultT3Exec: T3Exec = async (args) => {
  try {
    return (await execBinary('t3', args)).stdout
  } catch (error) {
    if (!isNotInstalledError(error)) throw error
    return (await execBinary(join(homedir(), '.local', 'bin', 't3'), args))
      .stdout
  }
}

function cleanString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim().slice(0, max)
  return trimmed || undefined
}

/** Extracts a normalized T3 version string, preferring semver tokens. */
export function normalizeT3Version(
  raw: string | null | undefined
): string | null {
  if (typeof raw !== 'string') return null
  const firstLine = raw
    .replace(ANSI_ESCAPE, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean)
  if (!firstLine) return null
  const semver = SEMVER_PATTERN.exec(firstLine)
  return (semver ? semver[1]! : firstLine).slice(0, 100)
}

/** Logs once per unknown T3 version encountered; known versions stay silent. */
export function createT3VersionGuard(warn: (message: string) => void) {
  const warned = new Set<string>()
  return {
    check(rawVersion: string | null | undefined): string | null {
      const version = normalizeT3Version(rawVersion)
      if (!version) return null
      if (
        !(TESTED_T3_VERSIONS as readonly string[]).includes(version) &&
        !warned.has(version)
      ) {
        warned.add(version)
        warn(
          `Untested T3 Code version ${version} (tested: ${TESTED_T3_VERSIONS.join(', ')}); continuing anyway.`
        )
      }
      return version
    },
  }
}

function validIdCandidate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value
    .trim()
    .replace(/^["']|["']$/g, '')
    .slice(0, 200)
  if (!trimmed || SKIP_ID_WORDS.has(trimmed.toLowerCase())) return null
  return trimmed
}

/** Parses `t3 status` output (JSON or human text) without throwing. */
export function parseT3Status(stdout: string): {
  environmentId: string | null
  version: string | null
} {
  const cleaned = stdout.replace(ANSI_ESCAPE, '').trim()
  if (!cleaned) return { environmentId: null, version: null }
  if (cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as Record<string, unknown>
      const nestedEnv =
        parsed.environment && typeof parsed.environment === 'object'
          ? (parsed.environment as Record<string, unknown>)
          : null
      const environmentId =
        validIdCandidate(parsed.environmentId) ??
        validIdCandidate(parsed.environment_id) ??
        validIdCandidate(parsed.envId) ??
        validIdCandidate(parsed.env_id) ??
        validIdCandidate(nestedEnv?.id) ??
        validIdCandidate(nestedEnv?.environmentId) ??
        validIdCandidate(parsed.id)
      const version =
        normalizeT3Version(
          typeof parsed.version === 'string'
            ? parsed.version
            : typeof parsed.t3Version === 'string'
              ? parsed.t3Version
              : null
        ) ?? null
      return { environmentId, version }
    } catch {
      /* Fall through to text parsing. */
    }
  }

  let environmentId: string | null = null
  let version: string | null = null
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    if (!environmentId) {
      const kv =
        /(?:^|[\s•*-])(?:environment\s*id|environment|env\s*id|env)\s*[:=]\s*["']?([A-Za-z0-9][A-Za-z0-9._:-]*)["']?/i.exec(
          line
        )
      const fromKv = validIdCandidate(kv?.[1])
      if (fromKv) environmentId = fromKv
      else if (/\benvironment\b|\benv\b/i.test(line)) {
        const prefixed = /\b(env_[A-Za-z0-9_-]+)\b/.exec(line)
        const uuid = UUID_PATTERN.exec(line)
        environmentId =
          validIdCandidate(prefixed?.[1]) ?? validIdCandidate(uuid?.[1])
      }
    }
    if (!version) {
      const verMatch = /^(?:t3\s*)?version\s*[:=]\s*(.+)$/i.exec(line)
      if (verMatch) version = normalizeT3Version(verMatch[1])
    }
  }
  return { environmentId, version }
}

function normalizeLinkedObject(item: unknown): T3LinkedEnvironment | null {
  if (typeof item === 'string') {
    const id = validIdCandidate(item)
    return id ? { id } : null
  }
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null
  const record = item as Record<string, unknown>
  const id =
    validIdCandidate(record.id) ??
    validIdCandidate(record.environmentId) ??
    validIdCandidate(record.environment_id) ??
    validIdCandidate(record.envId)
  if (!id) return null
  const label =
    cleanString(record.label, 200) ??
    cleanString(record.name, 200) ??
    cleanString(record.title, 200)
  const url =
    cleanString(record.url, 1000) ??
    cleanString(record.environmentUrl, 1000) ??
    cleanString(record.environment_url, 1000) ??
    cleanString(record.endpoint, 1000)
  let status = cleanString(record.status, 100) ?? cleanString(record.state, 100)
  if (!status && typeof record.online === 'boolean')
    status = record.online ? 'online' : 'offline'
  else if (!status && typeof record.connected === 'boolean')
    status = record.connected ? 'connected' : 'disconnected'
  return {
    id,
    ...(label ? { label } : {}),
    ...(url ? { url } : {}),
    ...(status ? { status } : {}),
  }
}

function dedupeLinked(items: T3LinkedEnvironment[]): T3LinkedEnvironment[] {
  const seen = new Set<string>()
  const out: T3LinkedEnvironment[] = []
  for (const item of items) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    out.push(item)
    if (out.length >= 50) break
  }
  return out
}

/** Parses `t3 environment list` output (JSON or tabular/bulleted text). */
export function parseT3EnvironmentList(stdout: string): T3LinkedEnvironment[] {
  const cleaned = stdout.replace(ANSI_ESCAPE, '').trim()
  if (!cleaned) return []
  if (/^(?:no linked environments|no environments|none)\b/i.test(cleaned))
    return []
  if (cleaned.startsWith('[') || cleaned.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleaned) as unknown
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
          ? ((parsed as Record<string, unknown>).environments ??
            (parsed as Record<string, unknown>).items ??
            (parsed as Record<string, unknown>).linked ??
            (parsed as Record<string, unknown>).data)
          : null
      if (Array.isArray(rawList))
        return dedupeLinked(
          rawList
            .map(normalizeLinkedObject)
            .filter((item): item is T3LinkedEnvironment => item !== null)
        )
    } catch {
      /* Fall through to text parsing. */
    }
  }

  const parsed: T3LinkedEnvironment[] = []
  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line || /^[─═|+=\-\s]+$/.test(line)) continue
    if (/^(?:no linked environments|no environments|none)\b/i.test(line))
      continue
    if (
      /^(?:id|environment\s*id)\b(?:\s|\|)+(?:label|name|url|status)\b/i.test(
        line
      )
    )
      continue

    if (line.includes('|')) {
      const cells = line
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean)
      if (cells.length >= 2) {
        const rawId = cells[0]!.replace(/^[-*•]\s*/, '')
        const id = validIdCandidate(rawId)
        if (!id) continue
        let url: string | undefined
        let status: string | undefined
        let label: string | undefined
        for (const cell of cells.slice(1)) {
          if (!url && /^https?:\/\//i.test(cell)) url = cell.slice(0, 1000)
          else if (!status && STATUS_WORDS.test(cell))
            status = cell.slice(0, 100)
          else if (!label && !SKIP_ID_WORDS.has(cell.toLowerCase()))
            label = cell.slice(0, 200)
        }
        parsed.push({
          id,
          ...(label ? { label } : {}),
          ...(url ? { url } : {}),
          ...(status ? { status } : {}),
        })
        continue
      }
    }

    let rest = line.replace(/^[-*•]\s*/, '').trim()
    let url: string | undefined
    const urlMatch = /(https?:\/\/[^\s)\]]+)/i.exec(rest)
    if (urlMatch) {
      url = urlMatch[1]!.slice(0, 1000)
      rest =
        `${rest.slice(0, urlMatch.index)} ${rest.slice(urlMatch.index + urlMatch[0].length)}`.trim()
    }
    let status: string | undefined
    const bracketStatus = /\[([A-Za-z0-9_-]+)\]\s*$/.exec(rest)
    if (bracketStatus && STATUS_WORDS.test(bracketStatus[1]!)) {
      status = bracketStatus[1]!.slice(0, 100)
      rest = rest.slice(0, bracketStatus.index).trim()
    } else {
      const parts = rest.split(/\s+/)
      const tail = parts.at(-1)
      if (parts.length >= 2 && tail && STATUS_WORDS.test(tail)) {
        status = tail.slice(0, 100)
        rest = parts.slice(0, -1).join(' ').trim()
      }
    }
    let label: string | undefined
    const parenLabel = /\(([^)]+)\)/.exec(rest)
    if (parenLabel) {
      label = parenLabel[1]!.trim().slice(0, 200) || undefined
      rest =
        `${rest.slice(0, parenLabel.index)} ${rest.slice(parenLabel.index + parenLabel[0].length)}`.trim()
    }
    const cols = rest.split(/\t+|\s{2,}/).filter(Boolean)
    const headCols = cols.length > 1 ? cols : rest.split(/\s+/).filter(Boolean)
    const id = validIdCandidate(headCols[0]?.replace(/:$/, ''))
    if (!id) continue
    if (!label && headCols.length > 1)
      label = headCols.slice(1).join(' ').trim().slice(0, 200) || undefined
    parsed.push({
      id,
      ...(label ? { label } : {}),
      ...(url ? { url } : {}),
      ...(status ? { status } : {}),
    })
  }
  return dedupeLinked(parsed)
}

function isNotInstalledError(error: unknown): boolean {
  const err = error as NodeJS.ErrnoException | null
  const code = err?.code
  const errno = err?.errno
  return (
    code === 'ENOENT' ||
    code === 'EACCES' ||
    errno === -2 ||
    errno === -13 ||
    (code as unknown) === 127
  )
}

/** Safely probes the local `t3` CLI for version, environment id, and linked environments. */
export async function probeT3(
  exec: T3Exec = defaultT3Exec
): Promise<T3ProbeResult> {
  let versionOutput = ''
  try {
    versionOutput = await exec(['--version'])
  } catch {
    return {
      t3EnvironmentId: null,
      t3Version: null,
      t3LinkedEnvironments: [],
    }
  }

  const [statusOut, envListOut] = await Promise.all([
    exec(['status']).catch(() => ''),
    exec(['environment', 'list']).catch(() => ''),
  ])
  const parsedStatus = parseT3Status(statusOut)
  return {
    t3EnvironmentId: parsedStatus.environmentId,
    t3Version: normalizeT3Version(versionOutput) ?? parsedStatus.version,
    t3LinkedEnvironments: parseT3EnvironmentList(envListOut),
  }
}
