import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ECOSYSTEM_CHARTER_BLOCK } from '@876/projects/guidance'

export const CHARTER_BLOCK_BEGIN_PREFIX = '<!-- BEGIN:876-ecosystem'
export const CHARTER_BLOCK_END = '<!-- END:876-ecosystem -->'
export const CANONICAL_CHARTER_RELATIVE_PATH = path.join(
  'plans',
  'ecosystem-docs-engine',
  'guidance',
  'charter-block.md'
)

export type CharterBlockSyncResult =
  | { status: 'missing-file'; agentsPath: string }
  | { status: 'missing-block'; agentsPath: string }
  | { status: 'no-canonical'; agentsPath: string }
  | { status: 'unchanged'; agentsPath: string; canonicalPath: string }
  | { status: 'updated'; agentsPath: string; canonicalPath: string }

export type CharterBlockCheckResult =
  | {
      status: 'missing-file'
      agentsPath: string
    }
  | {
      status: 'missing-block'
      agentsPath: string
    }
  | {
      status: 'matches'
      agentsPath: string
      canonicalPath: string
    }
  | {
      status: 'differs'
      agentsPath: string
      canonicalPath: string
    }
  | {
      status: 'present-unverified'
      agentsPath: string
    }

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n/g, '\n')
}

/**
 * Extract the exact `<!-- BEGIN:876-ecosystem ... -->` through
 * `<!-- END:876-ecosystem -->` block from Markdown text, or null if absent.
 */
export function extractCharterBlock(markdown: string): string | null {
  const normalized = normalizeNewlines(markdown)
  const startIdx = normalized.indexOf(CHARTER_BLOCK_BEGIN_PREFIX)
  if (startIdx < 0) return null
  const openEndIdx = normalized.indexOf('-->', startIdx)
  if (openEndIdx < 0) return null
  const endIdx = normalized.indexOf(CHARTER_BLOCK_END, openEndIdx + 3)
  if (endIdx < 0) return null
  return normalized.slice(startIdx, endIdx + CHARTER_BLOCK_END.length)
}

/**
 * Locate the canonical `charter-block.md` in `876-projects` when reachable.
 * Pass `override = null` to simulate an unreachable canonical file in tests.
 */
export function resolveCanonicalCharterPath(
  repoRoot: string,
  override?: string | null
): string | null {
  if (override === null) return null
  if (typeof override === 'string') {
    const resolved = path.resolve(override)
    return fs.existsSync(resolved) ? resolved : null
  }

  const localCandidate = path.join(repoRoot, CANONICAL_CHARTER_RELATIVE_PATH)
  if (fs.existsSync(localCandidate)) return localCandidate

  let moduleDir = path.dirname(fileURLToPath(import.meta.url))
  for (let depth = 0; depth < 4; depth++) {
    const candidate = path.join(moduleDir, CANONICAL_CHARTER_RELATIVE_PATH)
    if (fs.existsSync(candidate)) return candidate
    const parent = path.dirname(moduleDir)
    if (parent === moduleDir) break
    moduleDir = parent
  }

  const siblingCandidate = path.resolve(
    repoRoot,
    '..',
    '876-projects',
    CANONICAL_CHARTER_RELATIVE_PATH
  )
  if (fs.existsSync(siblingCandidate)) return siblingCandidate

  return null
}

/**
 * Walk up from `cwd` to locate the enclosing repository root for charter checks.
 * Prefers `.876/project.json` or `.git`, then `AGENTS.md`, falling back to `cwd`.
 */
export function findRepoRootForCharter(cwd: string = process.cwd()): string {
  const start = path.resolve(cwd)
  let dir = start
  let agentsFallback: string | null = null
  for (;;) {
    if (
      fs.existsSync(path.join(dir, '.876', 'project.json')) ||
      fs.existsSync(path.join(dir, '.git'))
    ) {
      return dir
    }
    if (!agentsFallback && fs.existsSync(path.join(dir, 'AGENTS.md'))) {
      agentsFallback = dir
    }
    const parent = path.dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return agentsFallback ?? start
}

function resolveCanonicalCharterBlock(
  repoRoot: string,
  canonicalOverride?: string | null
): { block: string; canonicalPath: string } | null {
  if (canonicalOverride === null) return null
  const canonicalPath = resolveCanonicalCharterPath(repoRoot, canonicalOverride)
  if (canonicalPath) {
    const canonicalText = fs.readFileSync(canonicalPath, 'utf8')
    const expectedBlock =
      extractCharterBlock(canonicalText) ??
      normalizeNewlines(canonicalText).trim()
    return { block: expectedBlock, canonicalPath }
  }
  if (typeof canonicalOverride === 'string') return null
  return {
    block: normalizeNewlines(ECOSYSTEM_CHARTER_BLOCK).trim(),
    canonicalPath: '@876/projects/guidance',
  }
}

/** Compare `AGENTS.md`'s 876-ecosystem charter block against the canonical source. */
export function checkCharterBlock(
  repoRoot: string,
  canonicalOverride?: string | null
): CharterBlockCheckResult {
  const agentsPath = path.join(repoRoot, 'AGENTS.md')
  if (!fs.existsSync(agentsPath)) {
    return { status: 'missing-file', agentsPath }
  }
  const agentsText = fs.readFileSync(agentsPath, 'utf8')
  const actualBlock = extractCharterBlock(agentsText)
  if (!actualBlock) {
    return { status: 'missing-block', agentsPath }
  }

  const canonical = resolveCanonicalCharterBlock(repoRoot, canonicalOverride)
  if (!canonical) {
    return { status: 'present-unverified', agentsPath }
  }

  return actualBlock === canonical.block
    ? { status: 'matches', agentsPath, canonicalPath: canonical.canonicalPath }
    : { status: 'differs', agentsPath, canonicalPath: canonical.canonicalPath }
}

/**
 * Sync the `<!-- BEGIN:876-ecosystem ... --> ... <!-- END:876-ecosystem -->`
 * block inside `AGENTS.md` from the canonical charter source.
 */
export function syncCharterBlock(
  repoRoot: string,
  canonicalOverride?: string | null
): CharterBlockSyncResult {
  const agentsPath = path.join(repoRoot, 'AGENTS.md')
  if (!fs.existsSync(agentsPath)) {
    return { status: 'missing-file', agentsPath }
  }
  const rawAgentsText = fs.readFileSync(agentsPath, 'utf8')
  const usesCrlf = rawAgentsText.includes('\r\n')
  const normalized = normalizeNewlines(rawAgentsText)
  const startIdx = normalized.indexOf(CHARTER_BLOCK_BEGIN_PREFIX)
  if (startIdx < 0) return { status: 'missing-block', agentsPath }
  const openEndIdx = normalized.indexOf('-->', startIdx)
  if (openEndIdx < 0) return { status: 'missing-block', agentsPath }
  const endIdx = normalized.indexOf(CHARTER_BLOCK_END, openEndIdx + 3)
  if (endIdx < 0) return { status: 'missing-block', agentsPath }

  const canonical = resolveCanonicalCharterBlock(repoRoot, canonicalOverride)
  if (!canonical) {
    return { status: 'no-canonical', agentsPath }
  }

  const blockEnd = endIdx + CHARTER_BLOCK_END.length
  const actualBlock = normalized.slice(startIdx, blockEnd)
  if (actualBlock === canonical.block) {
    return {
      status: 'unchanged',
      agentsPath,
      canonicalPath: canonical.canonicalPath,
    }
  }

  const updatedNormalized =
    normalized.slice(0, startIdx) + canonical.block + normalized.slice(blockEnd)
  const output = usesCrlf
    ? updatedNormalized.replace(/\n/g, '\r\n')
    : updatedNormalized
  fs.writeFileSync(agentsPath, output, 'utf8')
  return {
    status: 'updated',
    agentsPath,
    canonicalPath: canonical.canonicalPath,
  }
}
