import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')

/**
 * Surfaces whose recovery wording is a live enforcement promise. Digest
 * parity alone cannot catch a stale "continue anyway" sentence hiding in
 * these files, so this suite checks their semantics directly.
 */
const MANAGED_SURFACES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.agents/rules/876-projects-mcp.md',
  '.agents/rules/876-projects.md',
  'apps/projects-mcp/templates/876-projects-agent-rule.md',
  'packages/projects/src/guidance/core-source.json',
  'packages/projects/src/guidance/seed.ts',
  'packages/projects/src/guidance/generated-bootstrap.json',
  'apps/projects-mcp/src/tracking-reminders.ts',
  'apps/projects-mcp/src/guidance-cli.ts',
  'apps/projects-mcp/src/runtime-guidance-hook.ts',
  'apps/projects-mcp/src/capture/native-companion.ts',
  'apps/projects-mcp/src/instructions.ts',
  'apps/projects-mcp/src/guidance-instructions.ts',
]

const BANNED_RECOVERY = /continue authorized work|authorized work continues/i
const TASK_SCOPE =
  /task[-\s]?(mirror|sync|list)|projects tasks|tracking degradation/i

/**
 * Sentences promising recovery-by-continuing that are NOT explicitly scoped
 * to task-mirror/task-sync degradation. The task-mirror exception is the
 * only sanctioned "continue" recovery; presence repair always comes first.
 */
export function findUnqualifiedRecovery(text: string): string[] {
  // Join wrapped prose lines first: markdown wraps sentences arbitrarily, so
  // a scope marker on the previous line belongs to the same sentence.
  const sentences = text
    .replace(/\\n/g, '\n')
    .split(/\n\s*\n/)
    .flatMap((block) => block.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+/))
  return sentences
    .map((sentence) => sentence.trim())
    .filter(
      (sentence) => BANNED_RECOVERY.test(sentence) && !TASK_SCOPE.test(sentence)
    )
}

describe('guidance semantic parity', () => {
  it('flags the old continue-anyway recovery sentences', () => {
    expect(
      findUnqualifiedRecovery(
        'Preserve known IDs and repair tracking while authorized work continues.'
      )
    ).toHaveLength(1)
    expect(
      findUnqualifiedRecovery(
        'Preserve the gap in Delivery and continue authorized work.'
      )
    ).toHaveLength(1)
  })

  it('accepts repair-first wording and task-scoped recovery', () => {
    for (const sentence of [
      'Repair is required before work can continue.',
      'Establish live presence, verify the lease, and repair before continuing work.',
      'A degraded task mirror permits one recovery attempt, then continue authorized work and reconcile at the next snapshot.',
      'Other tracking degradation permits one bounded recovery attempt, then continue authorized work and reconcile.',
    ])
      expect(findUnqualifiedRecovery(sentence)).toEqual([])
  })

  it('finds no unqualified continue-anyway recovery in managed surfaces', () => {
    const violations = MANAGED_SURFACES.flatMap((surface) =>
      findUnqualifiedRecovery(readFileSync(resolve(root, surface), 'utf8')).map(
        (sentence) => `${surface}: ${sentence.slice(0, 160)}`
      )
    )
    expect(violations).toEqual([])
  })
})

/**
 * Directories harnesses load unconditionally. A conditional or legacy guide
 * inside one of these is loaded no matter what its own header says, so the
 * convention is enforced by filename: conditional guides live outside these
 * roots (for example .agents/compat/).
 */
const AUTO_LOAD_ROOTS = ['.claude/rules', '.agents/rules']

describe('auto-load root hygiene', () => {
  it('keeps legacy guides out of auto-load roots', () => {
    const violations: string[] = []
    for (const dir of AUTO_LOAD_ROOTS) {
      for (const entry of readdirSync(resolve(root, dir), {
        withFileTypes: true,
      })) {
        if (/legacy/i.test(entry.name)) violations.push(`${dir}/${entry.name}`)
      }
    }
    expect(violations).toEqual([])
  })

  it('keeps the legacy compatibility guide available outside auto-load', () => {
    const entries = readdirSync(resolve(root, '.agents/compat'))
    expect(entries).toContain('876-projects-legacy-presence.md')
  })
})
