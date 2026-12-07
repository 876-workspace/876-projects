import { existsSync, readdirSync } from 'node:fs'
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

  it('keeps every entry internally consistent', () => {
    for (const [key, meta] of Object.entries(AI_BRAND_MANIFEST)) {
      expect(meta.iconKey).toBe(key)
      expect(meta.url).toBe(`/${key}.svg`)
      expect(meta.file).toBe(`${key}.svg`)
      expect(AI_BRAND_CATEGORIES).toContain(meta.category)
      expect(key.startsWith(`${meta.category}/`)).toBe(true)
      expect(typeof meta.monochrome).toBe('boolean')
      expect(
        ['official', 'models-dev', 'lobe-icons', 'simple-icons', 'manual'],
        key
      ).toContain(meta.source)
      expect(existsSync(join(assetsDir, meta.file)), key).toBe(true)
    }
  })

  it('uses canonical file names', () => {
    for (const key of Object.keys(AI_BRAND_MANIFEST)) {
      const name = key.split('/')[1] ?? ''
      expect(name, key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
    }
  })
})
