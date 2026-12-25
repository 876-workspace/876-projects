import { describe, expect, it } from 'vitest'
import { renderDocumentFilename, sanitizeDocumentFilename } from './filename.js'

describe('document filename', () => {
  it('uses document.pdf for empty output', () => {
    expect(renderDocumentFilename('%document.number%', {})).toBe('document.pdf')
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
})

describe('document filename fallback and separator cleanup', () => {
  it('falls back to the document number when the pattern renders empty', () => {
    expect(
      renderDocumentFilename('%customer.name%', {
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
  it('keeps a single separator between two present values', () => {
    expect(
      renderDocumentFilename('%document.number% - %customer.name%', {
        'document.number': 'INV-1',
        'customer.name': 'Acme',
      })
    ).toBe('INV-1 - Acme.pdf')
  })
})
