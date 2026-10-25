import { describe, expect, it } from 'vitest'
import { layoutDefaults } from './layouts.js'
import {
  DOCUMENT_FILENAME_PRESETS,
  renderDocumentFilename,
  sanitizeDocumentFilename,
} from './filename.js'

describe('document filename', () => {
  it('uses the document number placeholder', () => {
    expect(
      renderDocumentFilename('%document.number%', {
        'document.number': 'INV-1',
      })
    ).toBe('INV-1.pdf')
  })
  it('uses document.pdf for empty output', () => {
    expect(renderDocumentFilename('%document.number%', {})).toBe('document.pdf')
  })
  it('uses document.pdf for empty pattern', () => {
    expect(renderDocumentFilename('', {})).toBe('document.pdf')
  })
  it('removes directory traversal separators', () => {
    expect(sanitizeDocumentFilename('../../etc/passwd')).toBe('etcpasswd.pdf')
  })
  it('removes NUL control characters', () => {
    expect(sanitizeDocumentFilename('IN\u0000V-1')).toBe('INV-1.pdf')
  })
  it('removes bidi override characters', () => {
    expect(sanitizeDocumentFilename('IN\u202eV-1')).toBe('INV-1.pdf')
  })
  it('caps a ten-thousand-character input', () => {
    expect(
      sanitizeDocumentFilename('a'.repeat(10000)).length
    ).toBeLessThanOrEqual(150)
  })
  it('forces one PDF extension', () => {
    expect(sanitizeDocumentFilename('INV-1.PDF')).toBe('INV-1.pdf')
  })
  it('uses the default pattern in every layout', () => {
    for (const layout of [
      'standard',
      'european',
      'spreadsheet',
      'elegant',
      'retail',
    ] as const)
      expect(layoutDefaults(layout, 'invoice').general.filenamePattern).toBe(
        '%document.number%'
      )
  })
})

describe('document filename fallback and separator cleanup', () => {
  it('falls back to the document number when the pattern renders empty', () => {
    expect(
      renderDocumentFilename('%customer.name%', {
        'document.number': 'INV-000012',
      })
    ).toBe('INV-000012.pdf')
  })
  it('falls back to the document number when only separators remain', () => {
    expect(
      renderDocumentFilename('%document.number% - %customer.name%', {
        'document.number': 'INV-000012',
      })
    ).toBe('INV-000012.pdf')
  })
  it('drops a trailing separator left by an empty customer placeholder', () => {
    expect(
      renderDocumentFilename('%document.number% - %customer.name%', {
        'document.number': 'INV-1',
        'customer.name': '',
      })
    ).toBe('INV-1.pdf')
  })
  it('drops a leading separator left by an empty organization placeholder', () => {
    expect(
      renderDocumentFilename('%organization.name% %document.number%', {
        'document.number': 'INV-1',
      })
    ).toBe('INV-1.pdf')
  })
  it('collapses doubled separators left by two empty placeholders', () => {
    expect(
      renderDocumentFilename(
        '%document.number% - %customer.name% - %document.date%',
        { 'document.number': 'INV-1' }
      )
    ).toBe('INV-1.pdf')
  })
  it('keeps a document.pdf fallback when no number is available', () => {
    expect(renderDocumentFilename('%customer.name%', {})).toBe('document.pdf')
  })
  it('keeps a single separator between two present values', () => {
    expect(
      renderDocumentFilename('%document.number% - %customer.name%', {
        'document.number': 'INV-1',
        'customer.name': 'Acme',
      })
    ).toBe('INV-1 - Acme.pdf')
  })
  it('exposes the three list-page presets with real placeholder keys', () => {
    expect(DOCUMENT_FILENAME_PRESETS.map((preset) => preset.pattern)).toEqual([
      '%document.number%',
      '%document.number% - %customer.name%',
      '%organization.name% %document.number% %document.date%',
    ])
  })
  it('renders the number-and-customer preset for the live preview', () => {
    expect(
      renderDocumentFilename(DOCUMENT_FILENAME_PRESETS[1].pattern, {
        'document.number': 'INV-000012',
        'customer.name': 'Acme',
      })
    ).toBe('INV-000012 - Acme.pdf')
  })
})
