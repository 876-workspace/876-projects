import { readdirSync } from 'node:fs'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { AI_BRAND_MANIFEST } from './manifest.js'
import { AI_BRAND_CATEGORIES } from './types.js'

const assetsDir = join(__dirname, '../../../../src/ai/branding/assets')

describe('AI brand manifest', () => {
  it('covers every asset file on disk exactly once', () => {
    const files: string[] = []
    for (const category of AI_BRAND_CATEGORIES) {
      let entries: string[] = []
      try {
        entries = readdirSync(join(assetsDir, category))
      } catch {
        continue
      }
      for (const file of entries) {
        if (file.endsWith('.svg'))
          files.push(`${category}/${file.slice(0, -4)}`)
      }
    }
    expect(Object.keys(AI_BRAND_MANIFEST).sort()).toEqual(files.sort())
  })
})
