import { createHash } from 'node:crypto'
import type { DevelopmentResumeSections } from '@876/projects/contracts'

export function resumeDigest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

/** Whole entries are retained, so a list cursor never skips partial content. */
export function boundedResumeSection<T>(
  items: T[],
  budget: number,
  count = items.length,
  cursor: (item: T) => string = () => ''
) {
  const data: T[] = []
  let bytes = 2
  for (const item of items) {
    const size = Buffer.byteLength(JSON.stringify(item)) + 1
    if (bytes + size > budget) break
    data.push(item)
    bytes += size
  }
  const truncated = data.length < count
  return {
    authoritative: true,
    included: true,
    truncated,
    count,
    returned: data.length,
    continuationCursor:
      truncated && data.length ? cursor(data[data.length - 1]) : null,
    data,
  }
}

export function resumeSection<T>(data: T | null) {
  return {
    authoritative: true,
    included: true,
    truncated: false,
    count: data === null ? 0 : 1,
    returned: data === null ? 0 : 1,
    continuationCursor: null as string | null,
    data,
  }
}

/** Composite revisions survive service restarts without storing client context. */
export function resumeDelta(
  sections: DevelopmentResumeSections,
  sessionId: string,
  known?: string
) {
  const hashes = Object.fromEntries(
    Object.entries(sections).map(([key, value]) => [key, resumeDigest(value)])
  )
  const version = Buffer.from(
    JSON.stringify({ session: resumeDigest(sessionId), hashes })
  ).toString('base64url')
  let prior: unknown = null
  try {
    if (known)
      prior = JSON.parse(Buffer.from(known, 'base64url').toString('utf8'))
  } catch {
    /* An unknown version requests a full envelope. */
  }
  const unchanged: string[] = []
  const context: Partial<DevelopmentResumeSections> = { ...sections }
  if (
    prior &&
    typeof prior === 'object' &&
    'session' in prior &&
    prior.session === resumeDigest(sessionId) &&
    'hashes' in prior &&
    prior.hashes &&
    typeof prior.hashes === 'object'
  ) {
    for (const key of Object.keys(
      sections
    ) as (keyof DevelopmentResumeSections)[]) {
      if (
        key in prior.hashes &&
        Reflect.get(prior.hashes, key) === hashes[key]
      ) {
        unchanged.push(key)
        delete context[key]
      }
    }
  }
  return {
    contextVersion: version,
    delta: unchanged.length > 0,
    unchanged,
    implementationContext: context,
  }
}
