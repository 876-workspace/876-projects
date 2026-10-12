import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')

const INTAKE_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.agents/rules/implementation-tracker.md',
  '.claude/rules/implementation-tracker.md',
] as const

const REQUIRED_INVARIANT = [
  'connected tracking',
  'deferred reconciliation',
  '.876/pending-tracking/',
] as const

// Regression surface for the implementation-tracking preflight: these phrases
// describe tracking as discretionary and let time-pressured models skip the
// preflight entirely. Genuinely optional features elsewhere may still use
// words like "optional" — this guard targets intake guidance only.
const BANNED_INTAKE_PHRASES = [
  'Projects is optional',
  'Projects use is encouraged',
  'Use of 876 Projects is encouraged',
] as const

const DELEGATION_FILES = [
  'AGENTS.md',
  'CLAUDE.md',
  '.agents/rules/implementation-tracker.md',
  '.claude/rules/implementation-tracker.md',
  '.agents/rules/agent-delegation.md',
  '.claude/rules/agent-delegation.md',
] as const

const REQUIRED_DELEGATION = ['never hand-edit harness', '876 mcp sync'] as const

describe('implementation-tracking intake wording', () => {
  for (const file of INTAKE_FILES) {
    it(`${file} keeps the two-path preflight invariant`, () => {
      const body = readFileSync(resolve(root, file), 'utf8')
      for (const phrase of REQUIRED_INVARIANT) expect(body).toContain(phrase)
    })

    it(`${file} does not regress to discretionary tracking language`, () => {
      const body = readFileSync(resolve(root, file), 'utf8')
      for (const phrase of BANNED_INTAKE_PHRASES)
        expect(body).not.toContain(phrase)
    })
  }

  for (const file of DELEGATION_FILES) {
    it(`${file} keeps the delegation bootstrap invariant`, () => {
      const body = readFileSync(resolve(root, file), 'utf8').toLowerCase()
      for (const phrase of REQUIRED_DELEGATION) expect(body).toContain(phrase)
    })
  }
})
