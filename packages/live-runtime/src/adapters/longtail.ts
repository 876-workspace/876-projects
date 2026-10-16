/**
 * Harnesses without a certified guard adapter (§17, Phase 3 long tail plus
 * hookless harnesses). They stay catalog-only L0 — no guard execution proof —
 * with an explicit reason instead of failing as "unknown harness".
 *
 * No guard adapter is generated from secondary-source event counts: hook
 * payload schemas and fail semantics for these harnesses are unverified
 * ([2nd]/[Verify] in the spec), and the handoff rule forbids guessing.
 * Each entry graduates to a real adapter only after first-party docs plus
 * conformance proof. Todo mirrors ship only where first-party docs
 * confirm the surface (OpenCode, Cline); everything else is unknown.
 */

export type L1OnlyHarness = {
  /** Why no guard adapter exists yet. */
  reason: string
  todoTool: string
  todoMirror: string
}

export const L1_ONLY_HARNESSES: Record<string, L1OnlyHarness> = {
  opencode: {
    reason: 'no command-hook transport; plugin events only',
    todoTool: 'todo tools',
    todoMirror: 'plugin-event',
  },
  cline: {
    reason: 'script hooks cannot fail closed; no proven session identity',
    todoTool: 'Focus Chain file',
    todoMirror: 'file-watch',
  },
  windsurf: {
    reason:
      'shell-hook blocking reported but payload schema unverified (secondary sources only)',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  kiro: {
    reason:
      'trigger blocking reported but payload schema unverified (secondary sources only)',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  droid: {
    reason:
      'hook events reported but fail semantics unverified (secondary sources only)',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  augment: {
    reason:
      'hook events reported but fail semantics unverified (secondary sources only)',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  amp: {
    reason:
      'Bun plugin hooks reported but blocking semantics unverified (secondary sources only)',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  aider: {
    reason: 'no hook interface identified; launcher supervision only',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
  continue: {
    reason: 'no hook documentation found; launcher supervision only',
    todoTool: 'unknown',
    todoMirror: 'none',
  },
}

export function l1OnlyNames(): string[] {
  return Object.keys(L1_ONLY_HARNESSES)
}
