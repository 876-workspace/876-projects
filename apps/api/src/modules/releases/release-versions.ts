/** Pure version and status rules for releases (v0: every unit stays below 1.0.0). */

export const RELEASE_VERSION_PATTERN =
  /^0\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-(alpha|beta)\.(0|[1-9]\d*))?$/

export const RELEASE_STATUSES = [
  'draft',
  'candidate',
  'released',
  'withdrawn',
] as const
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number]

export const RELEASE_CHANNELS = ['alpha', 'beta', 'stable'] as const
export type ReleaseChannel = (typeof RELEASE_CHANNELS)[number]

export type ParsedVersion = {
  minor: number
  patch: number
  pre: 'alpha' | 'beta' | null
  preNumber: number | null
}

export function isValidReleaseVersion(version: string): boolean {
  return RELEASE_VERSION_PATTERN.test(version)
}

export function parseReleaseVersion(version: string): ParsedVersion | null {
  const match = RELEASE_VERSION_PATTERN.exec(version)
  if (!match) return null
  return {
    minor: Number(match[1]),
    patch: Number(match[2]),
    pre: (match[4] as 'alpha' | 'beta' | undefined) ?? null,
    preNumber: match[5] === undefined ? null : Number(match[5]),
  }
}

export function channelOfVersion(version: string): ReleaseChannel {
  return parseReleaseVersion(version)?.pre ?? 'stable'
}

/** Orders versions; a prerelease sorts before its own release. Unparsable values sort first. */
export function compareReleaseVersions(a: string, b: string): number {
  const left = parseReleaseVersion(a)
  const right = parseReleaseVersion(b)
  if (!left || !right) return left ? 1 : right ? -1 : 0
  if (left.minor !== right.minor) return left.minor - right.minor
  if (left.patch !== right.patch) return left.patch - right.patch
  if (left.pre === right.pre) return (left.preNumber ?? 0) - (right.preNumber ?? 0)
  if (left.pre === null) return 1
  if (right.pre === null) return -1
  return left.pre === 'alpha' ? -1 : 1
}

const TRANSITIONS: Record<ReleaseStatus, readonly ReleaseStatus[]> = {
  draft: ['candidate', 'withdrawn'],
  candidate: ['released', 'withdrawn'],
  released: ['withdrawn'],
  withdrawn: [],
}

export function canTransitionRelease(
  from: ReleaseStatus,
  to: ReleaseStatus
): boolean {
  return TRANSITIONS[from].includes(to)
}

export type ProposalEntry = { bump: string; breaking: boolean }

export type ProposalInput = {
  /** Versions of every Release of the unit that was published (status `released`). */
  releasedVersions: readonly string[]
  /** Versions of every Release of the unit in any status, used to number prereleases. */
  existingVersions: readonly string[]
  entries: readonly ProposalEntry[]
  pre?: 'alpha' | 'beta'
}

/** The next version: first release ever is 0.1.0; breaking or minor entries move the minor. */
export function proposeReleaseVersion(input: ProposalInput): string {
  const latest = input.releasedVersions
    .filter((version) => parseReleaseVersion(version)?.pre === null)
    .sort(compareReleaseVersions)
    .at(-1)
  const parsed = latest ? parseReleaseVersion(latest) : null
  let base: string
  if (!parsed) {
    base = '0.1.0'
  } else if (input.entries.some((e) => e.breaking || e.bump === 'minor')) {
    base = `0.${parsed.minor + 1}.0`
  } else {
    base = `0.${parsed.minor}.${parsed.patch + 1}`
  }
  if (!input.pre) return base

  const prefix = `${base}-${input.pre}.`
  const used = input.existingVersions
    .filter((version) => version.startsWith(prefix))
    .map((version) => Number(version.slice(prefix.length)))
    .filter((n) => Number.isInteger(n))
  return `${prefix}${used.length ? Math.max(...used) + 1 : 0}`
}
