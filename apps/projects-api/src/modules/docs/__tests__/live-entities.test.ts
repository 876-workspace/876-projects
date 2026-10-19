import { existsSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import {
  LIVE_ENTITY_SEED,
  LIVE_RUNTIME_ROOT_KEY,
  assertLiveEntitySeedValid,
  type LiveEntitySeed,
} from '../live-entities.js'

const REPO_ROOT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  '..',
  '..',
  '..',
  '..'
)

describe('Live entity seed', () => {
  it('accepts the committed Live set', () => {
    expect(() => assertLiveEntitySeedValid()).not.toThrow()
    expect(LIVE_ENTITY_SEED.length).toBeGreaterThan(0)
  })

  it('roots the tree at the Live runtime under the application anchor', () => {
    const roots = LIVE_ENTITY_SEED.filter((entity) => entity.parentKey === null)
    expect(roots.map((entity) => entity.key)).toEqual([LIVE_RUNTIME_ROOT_KEY])
  })

  it('binds every entity to source that exists in the repo', () => {
    for (const entity of LIVE_ENTITY_SEED) {
      expect(entity.bindings.length).toBeGreaterThan(0)
      for (const binding of entity.bindings) {
        expect(
          existsSync(resolve(REPO_ROOT, binding.locator)),
          `${entity.key} binds missing ${binding.locator}`
        ).toBe(true)
      }
    }
  })

  it('rejects invalid keys, duplicates, and dangling parents', () => {
    const base: LiveEntitySeed = {
      key: 'live-x',
      name: 'X',
      kind: 'feature',
      profile: 'generic',
      summary: 'X.',
      parentKey: null,
      bindings: [{ locator: 'apps/projects-api/src/modules/runtime' }],
    }
    expect(() =>
      assertLiveEntitySeedValid([{ ...base, key: 'Not A Key' }])
    ).toThrow(/not a valid key/)
    expect(() =>
      assertLiveEntitySeedValid([base, { ...base, name: 'Y' }])
    ).toThrow(/listed twice/)
    expect(() =>
      assertLiveEntitySeedValid([{ ...base, parentKey: 'missing' }])
    ).toThrow(/unknown/)
    expect(() =>
      assertLiveEntitySeedValid([{ ...base, bindings: [] }])
    ).toThrow(/no source binding/)
    expect(() =>
      assertLiveEntitySeedValid([
        { ...base, bindings: [{ locator: '../escape' }] },
      ])
    ).toThrow(/invalid path/)
  })
})
