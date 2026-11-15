/**
 * Client/API version compatibility check. Clients send their SemVer package
 * version in `x-projects-client-version`; versions below `MIN_CLIENT_VERSION`
 * receive `projects/client-outdated`, while unidentified requests are served.
 */

export const CLIENT_NAME_HEADER = 'x-projects-client'
export const CLIENT_REVISION_HEADER = 'x-projects-client-revision'
export const CLIENT_VERSION_HEADER = 'x-projects-client-version'
export const CLIENT_STATUS_HEADER = 'x-projects-client-status'
export const MIN_CLIENT_VERSION_HEADER = 'x-projects-min-client-version'

export const MIN_CLIENT_VERSION = '0.0.0'

export const CLIENT_OUTDATED_ERROR_CODE = 'projects/client-outdated'

export const MCP_OUTDATED_CAUSE =
  'This MCP build is older than the Projects API; rebuild or update.'

export type ClientIdentity = {
  name: string
  version: string
  revision?: string | undefined
}

export type ClientCompatibility =
  | { status: 'supported' }
  | { status: 'unidentified' }
  | { status: 'unsupported'; message: string }

export const MCP_UPDATE_INSTRUCTION =
  'Rebuild the agent tools from a clean origin/main checkout with `pnpm --dir <repo> agent-tools:build`, then restart the harness. Do not point PROJECTS_MCP_DIR at a feature branch.'

type ParsedSemver = {
  major: number
  minor: number
  patch: number
  prerelease: string[]
  canonical: string
}

const SEMVER_RE =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

function parseSemver(value: string | null | undefined): ParsedSemver | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > 128) return null
  const match = SEMVER_RE.exec(trimmed)
  if (!match) return null
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (
    !Number.isSafeInteger(major) ||
    !Number.isSafeInteger(minor) ||
    !Number.isSafeInteger(patch)
  ) {
    return null
  }
  const preRaw = match[4]
  const prerelease = preRaw ? preRaw.split('.') : []
  const canonical = `${major}.${minor}.${patch}${preRaw ? `-${preRaw}` : ''}`
  return { major, minor, patch, prerelease, canonical }
}

/**
 * Formats an actionable error explaining that the caller must be upgraded to
 * at least the API's minimum supported client version (or revision).
 */
export function clientOutdatedMessage(input: {
  name?: string | undefined
  revision?: string | undefined
  version?: string | null | undefined
  minVersion?: string | null | undefined
  minimum?: string | undefined
  received?: string | undefined
}): string {
  const who = `${input.name ?? 'client'}${input.revision ? ` revision ${input.revision}` : ''}`
  if (
    input.version !== undefined &&
    input.version !== null &&
    input.minVersion !== undefined &&
    input.minVersion !== null
  ) {
    return `${MCP_OUTDATED_CAUSE} This ${who} (version ${input.version}) is older than this Projects API supports (minimum ${input.minVersion}). ${MCP_UPDATE_INSTRUCTION}`
  }
  const minLabel = input.minimum ?? input.minVersion ?? 'current'
  const recLabel = input.received ?? input.revision ?? 'unknown'
  return `${MCP_OUTDATED_CAUSE} This ${who} (${recLabel}) is older than this Projects API supports (minimum ${minLabel}). ${MCP_UPDATE_INSTRUCTION}`
}

/**
 * Parses a combined `x-projects-client` header such as `mcp/0.1.0+cec0cb44`
 * or a plain client name such as `projects-mcp`.
 */
export function parseClientHeader(value: string | null | undefined): {
  name?: string
  version?: string
  revision?: string
} {
  if (typeof value !== 'string') return {}
  const trimmed = value.trim()
  if (!trimmed) return {}
  const match =
    /^([a-zA-Z0-9._@-]+)(?:\/([a-zA-Z0-9._-]+))?(?:\+([a-zA-Z0-9._-]+))?$/.exec(
      trimmed
    )
  if (!match) return {}
  return {
    ...(match[1] ? { name: match[1] } : {}),
    ...(match[2] ? { version: match[2] } : {}),
    ...(match[3] ? { revision: match[3] } : {}),
  }
}

/** Parses a SemVer client version string; non-SemVer inputs return null. */
export function parseClientVersion(
  value: string | null | undefined
): string | null {
  return parseSemver(value)?.canonical ?? null
}

/**
 * Compares two SemVer strings (`0.x.y[-pre.n]`) using SemVer 2.0.0
 * precedence; prerelease versions sort before their release.
 */
export function compareVersions(a: string, b: string): number {
  const left = parseSemver(a)
  if (!left) throw new RangeError(`Invalid version: ${a}`)
  const right = parseSemver(b)
  if (!right) throw new RangeError(`Invalid version: ${b}`)

  if (left.major !== right.major) return left.major < right.major ? -1 : 1
  if (left.minor !== right.minor) return left.minor < right.minor ? -1 : 1
  if (left.patch !== right.patch) return left.patch < right.patch ? -1 : 1

  const aPre = left.prerelease
  const bPre = right.prerelease
  if (aPre.length === 0 && bPre.length === 0) return 0
  if (aPre.length === 0) return 1
  if (bPre.length === 0) return -1

  const limit = Math.min(aPre.length, bPre.length)
  for (let i = 0; i < limit; i++) {
    const idA = aPre[i]!
    const idB = bPre[i]!
    if (idA === idB) continue
    const numA = /^\d+$/.test(idA)
    const numB = /^\d+$/.test(idB)
    if (numA && numB) {
      const nA = Number(idA)
      const nB = Number(idB)
      if (nA !== nB) return nA < nB ? -1 : 1
      continue
    }
    if (numA !== numB) return numA ? -1 : 1
    return idA < idB ? -1 : 1
  }
  if (aPre.length === bPre.length) return 0
  return aPre.length < bPre.length ? -1 : 1
}

export function evaluateClientCompatibility(
  client: {
    version: string | null
    name?: string
    revision?: string
  },
  minVersion: string = MIN_CLIENT_VERSION,
  minRevision?: string | null
): ClientCompatibility {
  if (minRevision && client.revision) {
    const cleanRev = client.revision.replace(/-dirty$/, '')
    const cleanMin = minRevision.trim()
    if (
      cleanMin &&
      cleanRev !== 'dev' &&
      !cleanRev.startsWith(cleanMin) &&
      !cleanMin.startsWith(cleanRev)
    ) {
      return {
        status: 'unsupported',
        message: clientOutdatedMessage({
          name: client.name,
          revision: client.revision,
          minimum: cleanMin,
          received: client.revision,
        }),
      }
    }
  }
  const version = parseClientVersion(client.version)
  if (version === null) {
    return client.revision && minRevision
      ? { status: 'supported' }
      : { status: 'unidentified' }
  }
  const minimum = parseClientVersion(minVersion)
  if (minimum === null) {
    throw new RangeError(`Invalid minimum version: ${minVersion}`)
  }
  if (compareVersions(version, minimum) >= 0) return { status: 'supported' }
  return {
    status: 'unsupported',
    message: clientOutdatedMessage({
      name: client.name,
      revision: client.revision,
      version,
      minVersion: minimum,
    }),
  }
}

/** Headers a client sends so the API can verify compatibility. */
export function clientIdentityHeaders(
  identity: ClientIdentity
): Record<string, string> {
  const clientHeader = identity.revision
    ? `${identity.name}/${identity.version}+${identity.revision}`
    : `${identity.name}/${identity.version}`
  return {
    [CLIENT_NAME_HEADER]: clientHeader,
    [CLIENT_VERSION_HEADER]: identity.version,
    ...(identity.revision
      ? { [CLIENT_REVISION_HEADER]: identity.revision }
      : {}),
  }
}
