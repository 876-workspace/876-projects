import { renderTemplateContent, type PlaceholderValues } from './placeholders.js'

export const DOCUMENT_FILENAME_PRESETS = [
  { label: 'Document number', pattern: '%document.number%' },
  { label: 'Number and customer', pattern: '%document.number% - %customer.name%' },
  {
    label: 'Organization, number and date',
    pattern: '%organization.name% %document.number% %document.date%',
  },
] as const

export type DocumentFilenamePreset =
  (typeof DOCUMENT_FILENAME_PRESETS)[number]

function collapseDanglingSeparators(stem: string): string {
  let out = stem.replace(/\s+/g, ' ').trim()
  out = out.replace(/-{2,}/g, '-').replace(/_{2,}/g, '_')
  out = out.replace(/(?:\s*[-_]\s*){2,}/g, ' - ')
  out = out.replace(/^[\s\-_]+/, '').replace(/[\s\-_]+$/, '')
  out = out.replace(/(?:\s*[-_]\s*){2,}/g, ' - ')
  return out.trim().replace(/^[\s\-_]+/, '').replace(/[\s\-_]+$/, '')
}

export function sanitizeDocumentFilename(value: string): string {
  const safe = value
    .replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, '')
    .replace(/\.\.+/g, '.')
    .trim()
    .replace(/^\.+|\.+$/g, '')
  const stem = safe
    .replace(/\.pdf$/i, '')
    .slice(0, 146)
    .trim()
  return `${stem || 'document'}.pdf`
}

export function renderDocumentFilename(
  pattern: string,
  values: PlaceholderValues
): string {
  const rendered = renderTemplateContent(pattern, values)
  const stem = collapseDanglingSeparators(rendered)
  if (stem) return sanitizeDocumentFilename(stem)
  const fallback = (values['document.number'] ?? '').trim()
  const collapsedFallback = collapseDanglingSeparators(fallback)
  if (collapsedFallback) return sanitizeDocumentFilename(collapsedFallback)
  if (fallback) return sanitizeDocumentFilename(fallback)
  return sanitizeDocumentFilename('document')
}
