import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '../../..')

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
      if (!existsSync(resolve(root, dir))) continue
      for (const entry of readdirSync(resolve(root, dir), {
        withFileTypes: true,
      })) {
        if (/legacy/i.test(entry.name)) violations.push(`${dir}/${entry.name}`)
      }
    }
    expect(violations).toEqual([])
  })
})
