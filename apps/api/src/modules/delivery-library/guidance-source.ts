import { stat } from 'node:fs/promises'
import {
  type GuidanceEntry,
  guidanceArtifactSchema,
  guidanceRevisionSchema,
} from '@876/projects/guidance'

import type { GitShaResolver } from './git-pin.js'
import { DEFAULT_DELIVERY_LIBRARY_ROOT, loadDeliveryLibrary } from './loader.js'
import {
  DELIVERY_LIBRARY_REPOSITORY_ID,
  type DeliveryQualityResource,
  type DeliverySkillResource,
  type DeliveryStackResource,
  type LoadedDeliveryLibrary,
  type PinnedLibraryResource,
} from './types.js'

export type GitPinResolver = GitShaResolver

export type DeliveryLibraryGuidanceSourceOptions = {
  libraryRoot?: string
  repositoryId?: string
  commitShaPin?: string
  gitResolver?: GitPinResolver
  gitShaResolver?: GitShaResolver
}

export type DeliveryLibraryGuidanceSource = {
  id: string
  entries(context: {
    organizationId: string
    channel: 'stable' | 'canary'
  }): Promise<GuidanceEntry[]>
}

export type PreparedGuidanceDraftPayload = {
  slug: string
  name: string
  description: string
  kind: 'template' | 'skill' | 'guide' | 'reference'
  sourceRepositoryId: string
  sourcePath: string
  sourceRevision: string
  sourceChecksum: string
  bodyMarkdown: string
  card: {
    summary: string
    rules: string[]
  }
  changeSummary: string
  workIntents: string[]
}

const MAX_CARD_WORDS = 115
const MAX_SUMMARY_WORDS = 45
const MAX_BODY_BYTES = 130_000

function normalizeSpaces(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function truncateWords(text: string, maxWords: number): string {
  const clean = normalizeSpaces(text)
  if (!clean) {
    return ''
  }
  const words = clean.split(' ')
  if (words.length <= maxWords) {
    return clean
  }
  return `${words.slice(0, Math.max(1, maxWords)).join(' ')}`
}

function countWords(text: string): number {
  const clean = normalizeSpaces(text)
  return clean ? clean.split(' ').length : 0
}

function truncateUtf8(text: string, maxBytes: number): string {
  const buf = Buffer.from(text, 'utf8')
  if (buf.byteLength <= maxBytes) {
    return text
  }
  let end = maxBytes
  while (end > 0 && (buf[end] & 0xc0) === 0x80) {
    end -= 1
  }
  return buf.subarray(0, end).toString('utf8').trimEnd()
}

function truncateChars(text: string, maxLength: number): string {
  const clean = normalizeSpaces(text)
  if (clean.length <= maxLength) {
    return clean
  }
  return clean.slice(0, Math.max(1, maxLength - 3)).trimEnd() + '...'
}

/**
 * Builds a concise Guidance card strictly bounded within Community's 120-word budget.
 */
export function buildBoundedGuidanceCard(
  summaryText: string,
  candidateRules: string[],
  maxTotalWords = MAX_CARD_WORDS,
): { summary: string; rules: string[] } {
  const fallbackSummary = truncateWords(summaryText || 'Delivery library guidance.', MAX_SUMMARY_WORDS)
  const summary = fallbackSummary || 'Delivery library guidance.'
  let usedWords = countWords(summary)
  const rules: string[] = []

  for (const rawRule of candidateRules) {
    const rule = normalizeSpaces(rawRule)
    if (!rule) {
      continue
    }
    const remaining = maxTotalWords - usedWords
    if (remaining < 4) {
      break
    }
    const candidateWords = countWords(rule)
    if (candidateWords <= remaining) {
      rules.push(rule)
      usedWords += candidateWords
    } else if (remaining >= 10) {
      const shortened = truncateWords(rule, remaining)
      rules.push(shortened)
      usedWords += countWords(shortened)
      break
    }
  }

  return { summary, rules }
}

function extractRuleLinesFromMarkdown(markdown: string, limit = 5): string[] {
  const rules: string[] = []
  for (const rawLine of markdown.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    const match = trimmed.match(/^(?:[-*]|\d+\.)\s+(?:\[[ xX]\]\s+)?(.+)$/)
    if (!match?.[1]) {
      continue
    }
    const text = normalizeSpaces(match[1].replace(/`([^`]+)`/g, '$1'))
    if (text) {
      rules.push(text)
      if (rules.length >= limit) {
        break
      }
    }
  }
  return rules
}

function appendPinFooter(markdown: string, pin: PinnedLibraryResource): string {
  const header = [
    `> Source: \`${pin.sourceRepositoryId}:${pin.path}\``,
    `> Commit SHA: \`${pin.commitSha}\` (${pin.checksum})`,
  ].join('\n')
  return truncateUtf8(`${header}\n\n${markdown.trim()}`, MAX_BODY_BYTES)
}

function prepareSkillGuidance(
  skill: DeliverySkillResource,
  pin: PinnedLibraryResource,
): PreparedGuidanceDraftPayload {
  const rules = extractRuleLinesFromMarkdown(skill.bodyMarkdown, 4)
  return {
    slug: `delivery-library/skills/${skill.key}`,
    name: truncateChars(`Skill: ${skill.name}`, 200),
    description: truncateChars(skill.description, 1000),
    kind: 'skill',
    sourceRepositoryId: pin.sourceRepositoryId,
    sourcePath: pin.path,
    sourceRevision: pin.commitSha,
    sourceChecksum: pin.checksum,
    bodyMarkdown: appendPinFooter(skill.bodyMarkdown, pin),
    card: buildBoundedGuidanceCard(skill.description, rules),
    changeSummary: truncateChars(`Sync delivery skill ${skill.key} @ ${pin.commitSha}`, 1000),
    workIntents: ['implementation', 'verification'],
  }
}

function prepareStackGuidance(
  stack: DeliveryStackResource,
  pin: PinnedLibraryResource,
): PreparedGuidanceDraftPayload {
  const structuredBody = [
    `# Stack Baseline: ${stack.name}`,
    '',
    stack.summary,
    '',
    '## Technology Profile',
    `- Runtime: ${stack.runtime} (${stack.packageManager})`,
    `- Framework: ${stack.framework}`,
    `- Database: ${stack.database}`,
    ...(stack.cms ? [`- CMS: ${stack.cms}`] : []),
    ...(stack.orm ? [`- ORM: ${stack.orm}`] : []),
    ...(stack.authentication ? [`- Authentication: ${stack.authentication}`] : []),
    ...(stack.payments ? [`- Payments: ${stack.payments}`] : []),
    `- Styling & Forms: ${stack.styling} / ${stack.formsAndValidation}`,
    `- Email & Analytics: ${stack.emailTransport} / ${stack.analyticsAndSeo}`,
    `- Hosting: ${stack.hosting}`,
    '',
    '## Constraints',
    ...stack.constraints.map((c) => `- ${c}`),
    '',
    '## Exclusions',
    ...stack.exclusions.map((e) => `- ${e}`),
    '',
    '## CI Checks',
    ...stack.ciChecks.map((check) => `- \`${check}\``),
    '',
    stack.guideMarkdown,
  ].join('\n')

  return {
    slug: `delivery-library/stacks/${stack.key}`,
    name: truncateChars(`Stack: ${stack.name}`, 200),
    description: truncateChars(stack.summary, 1000),
    kind: 'guide',
    sourceRepositoryId: pin.sourceRepositoryId,
    sourcePath: pin.path,
    sourceRevision: pin.commitSha,
    sourceChecksum: pin.checksum,
    bodyMarkdown: appendPinFooter(structuredBody, pin),
    card: buildBoundedGuidanceCard(stack.summary, stack.constraints.slice(0, 4)),
    changeSummary: truncateChars(`Sync stack guide ${stack.key} @ ${pin.commitSha}`, 1000),
    workIntents: ['planning', 'implementation'],
  }
}

function prepareQualityGuidance(
  item: DeliveryQualityResource,
  pin: PinnedLibraryResource,
): PreparedGuidanceDraftPayload {
  return {
    slug: `delivery-library/quality/${item.key}`,
    name: truncateChars(`Quality: ${item.title}`, 200),
    description: truncateChars(item.summary, 1000),
    kind: 'reference',
    sourceRepositoryId: pin.sourceRepositoryId,
    sourcePath: pin.path,
    sourceRevision: pin.commitSha,
    sourceChecksum: pin.checksum,
    bodyMarkdown: appendPinFooter(item.bodyMarkdown, pin),
    card: buildBoundedGuidanceCard(item.summary, item.checklistItems.slice(0, 4)),
    changeSummary: truncateChars(`Sync quality baseline ${item.key} @ ${pin.commitSha}`, 1000),
    workIntents: ['verification', 'review'],
  }
}

export function buildDeliveryGuidancePayloads(
  library: LoadedDeliveryLibrary,
): PreparedGuidanceDraftPayload[] {
  const payloads: PreparedGuidanceDraftPayload[] = []

  for (const key of Object.keys(library.skills).sort()) {
    const skill = library.skills[key]
    const pin = library.pinsByPath[skill.path]
    if (pin) {
      payloads.push(prepareSkillGuidance(skill, pin))
    }
  }

  for (const key of Object.keys(library.stacks).sort()) {
    const stack = library.stacks[key]
    const pin = library.pinsByPath[stack.path]
    if (pin) {
      payloads.push(prepareStackGuidance(stack, pin))
    }
  }

  for (const key of Object.keys(library.quality).sort()) {
    const item = library.quality[key]
    const pin = library.pinsByPath[item.path]
    if (pin) {
      payloads.push(prepareQualityGuidance(item, pin))
    }
  }

  return payloads
}

function toGuidanceEntry(
  payload: PreparedGuidanceDraftPayload,
  organizationId: string,
  channel: 'stable' | 'canary',
  timestamp: number,
): GuidanceEntry {
  const slugSegment = payload.slug.replace(/[^a-z0-9._-]+/gi, '_')
  const artifactId = `dl_art_${slugSegment}`
  const revisionId = `dl_rev_${slugSegment}_${payload.sourceChecksum.slice(7, 19)}`

  const artifact = guidanceArtifactSchema.parse({
    id: artifactId,
    slug: payload.slug,
    name: payload.name,
    description: payload.description,
    kind: payload.kind,
    ownerType: 'organization',
    ownerId: organizationId,
    scopeType: 'organization',
    scopeId: organizationId,
    organizationId,
    scopeKey: `organization:${organizationId}`,
    status: 'published',
    managedBy: 'seed',
    locked: true,
    protected: false,
    sourceMode: 'repository',
    sourceRepositoryId: payload.sourceRepositoryId,
    sourcePath: payload.sourcePath,
    sourceRevision: payload.sourceRevision,
    sourceChecksum: payload.sourceChecksum,
    sourceSyncedAt: timestamp,
    stableRevisionId: revisionId,
    canaryRevisionId: channel === 'canary' ? revisionId : null,
    createdAt: timestamp,
    updatedAt: timestamp,
  })

  const revision = guidanceRevisionSchema.parse({
    id: revisionId,
    guidanceId: artifactId,
    revision: 1,
    bodyMarkdown: payload.bodyMarkdown,
    card: payload.card,
    applicability: {
      workIntents: payload.workIntents,
      roles: [],
      executionPatterns: [],
      harnesses: [],
      modelDevelopers: [],
      modelFamilies: [],
      models: [],
      recoveryOnly: false,
      paths: [],
      tools: [],
      errorCodes: [],
    },
    enforcement: 'recommended',
    changeSummary: payload.changeSummary,
    checksum: payload.sourceChecksum,
    source: 'seed',
    createdByUserId: null,
    createdAt: timestamp,
  })

  return {
    artifact,
    revision,
    source: payload.sourceRepositoryId,
  }
}

async function checkoutIsMissing(root: string): Promise<boolean> {
  try {
    await stat(root)
    return false
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') return true
    throw error
  }
}

export function createDeliveryLibraryGuidanceSource(
  options: DeliveryLibraryGuidanceSourceOptions = {},
): DeliveryLibraryGuidanceSource {
  const id = options.repositoryId?.trim() || DELIVERY_LIBRARY_REPOSITORY_ID
  const gitShaResolver = options.gitResolver ?? options.gitShaResolver

  return {
    id,
    async entries({ organizationId, channel }) {
      const targetRoot = options.libraryRoot ?? DEFAULT_DELIVERY_LIBRARY_ROOT
      if (!options.commitShaPin && await checkoutIsMissing(targetRoot)) return []
      let library: LoadedDeliveryLibrary
      try {
        library = await loadDeliveryLibrary({
          libraryRoot: targetRoot,
          repositoryId: id,
          commitShaPin: options.commitShaPin,
          gitShaResolver,
        })
      } catch (error) {
        if (options.commitShaPin || (error as NodeJS.ErrnoException)?.code !== 'ENOENT')
          throw error
        // A checkout can disappear between deployment's directory check and
        // the loader's scan. Only a missing root is optional; a missing file
        // within a present checkout must still show the real library error.
        if (await checkoutIsMissing(targetRoot)) return []
        throw error
      }
      const now = Math.floor(Date.now() / 1000)
      const payloads = buildDeliveryGuidancePayloads(library)
      return payloads.map((payload) => toGuidanceEntry(payload, organizationId, channel, now))
    },
  }
}
