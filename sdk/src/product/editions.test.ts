import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { runtimeCapabilitiesSchema } from '../delivery-capabilities.js'
import { EDITION_FEATURES, formatEditionGate } from './editions.js'

function parseFeaturesTable(markdown: string): string[][] {
  const lines = markdown.split('\n')
  const featuresHeaderIndex = lines.findIndex(
    (line) => line.trim() === '## Features'
  )
  if (featuresHeaderIndex === -1) {
    throw new Error(
      'Could not find ## Features header in editions-feature-map.md'
    )
  }

  const tableLines: string[] = []
  for (let i = featuresHeaderIndex + 1; i < lines.length; i++) {
    const line = lines[i]?.trim() ?? ''
    if (line.startsWith('|')) {
      tableLines.push(line)
    } else if (tableLines.length > 0) {
      break
    }
  }

  // Skip header and separator rows
  const rows = tableLines.slice(2)
  return rows.map((row) => {
    const rawCells = row.split('|')
    return rawCells.slice(1, -1).map((cell) => cell.trim().replace(/`/g, ''))
  })
}

describe('EDITION_FEATURES', () => {
  it('mirrors docs/architecture/editions-feature-map.md row for row', () => {
    const docPath = fileURLToPath(
      new URL(
        '../../../docs/architecture/editions-feature-map.md',
        import.meta.url
      )
    )
    const docContent = readFileSync(docPath, 'utf-8')
    const docRows = parseFeaturesTable(docContent)

    const expectedRows = EDITION_FEATURES.map((f) => [
      f.key,
      f.availability,
      formatEditionGate(f.gate),
      f.owner,
      f.summary,
    ])

    expect(expectedRows).toEqual(docRows)
  })

  it('ensures every capability gate names a key of runtimeCapabilitiesSchema.shape', () => {
    const capabilityKeys = Object.keys(runtimeCapabilitiesSchema.shape)
    for (const feature of EDITION_FEATURES) {
      if (feature.gate.kind === 'capability') {
        expect(capabilityKeys).toContain(feature.gate.capability)
      }
    }
  })

  it('ensures every cloud-only feature has a gate other than none, except entries with a note', () => {
    for (const feature of EDITION_FEATURES) {
      if (feature.availability === 'cloud-only') {
        if (feature.gate.kind === 'none') {
          expect(feature.gate.note).toBeDefined()
        } else {
          expect(feature.gate.kind).not.toBe('none')
        }
      }
    }
  })

  it('ensures key values are unique', () => {
    const keys = EDITION_FEATURES.map((f) => f.key)
    const uniqueKeys = new Set(keys)
    expect(uniqueKeys.size).toBe(keys.length)
  })
})
