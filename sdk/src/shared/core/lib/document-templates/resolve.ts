import { layoutDefaults } from './layouts.js'
import {
  DOCUMENT_TEMPLATE_SECTION_KEYS,
  documentTemplateSettingsSchema,
  paperSizeAllowedForDocumentType,
  type DocumentTemplateLayoutKey,
  type DocumentTemplateSettings,
  type DocumentTemplateType,
} from './schema.js'

type Keyed = { key: string }

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * A keyed list (detail fields, table columns) keeps the default order and
 * membership: a stored entry only restyles the default entry with the same
 * key, so a removed or unknown key can never add a column to a document.
 */
function mergeKeyedList(defaults: Keyed[], stored: unknown): Keyed[] {
  if (!Array.isArray(stored)) return defaults

  const storedByKey = new Map<string, Record<string, unknown>>()
  for (const entry of stored)
    if (isPlainObject(entry) && typeof entry.key === 'string')
      storedByKey.set(entry.key, entry)

  return defaults.map((entry) => {
    const override = storedByKey.get(entry.key)
    return override ? { ...entry, ...override, key: entry.key } : entry
  })
}

function mergeSection(
  defaults: Record<string, unknown>,
  stored: Record<string, unknown>
): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...defaults }

  for (const [field, defaultValue] of Object.entries(defaults)) {
    if (!(field in stored)) continue
    const storedValue = stored[field]

    if (Array.isArray(defaultValue))
      merged[field] =
        field === 'annexures' && Array.isArray(storedValue)
          ? storedValue
          : mergeKeyedList(defaultValue as Keyed[], storedValue)
    else if (isPlainObject(defaultValue) && isPlainObject(storedValue))
      merged[field] = { ...defaultValue, ...storedValue }
    else merged[field] = storedValue
  }

  return merged
}

/**
 * `layout default → stored overrides → resolved settings`.
 *
 * Stored overrides come from a database column and may be stale or malformed
 * after a schema change. Each section is validated on its own: a section that
 * no longer validates falls back to its layout default rather than failing
 * the whole document, so one bad field cannot stop an invoice from rendering.
 */
export function resolveDocumentTemplate(
  layoutKey: DocumentTemplateLayoutKey,
  documentType: DocumentTemplateType,
  overrides: unknown
): DocumentTemplateSettings {
  const defaults = layoutDefaults(layoutKey, documentType)
  if (!isPlainObject(overrides)) return defaults

  const shape = documentTemplateSettingsSchema.shape
  const resolved = { ...defaults } as Record<string, unknown>

  for (const section of DOCUMENT_TEMPLATE_SECTION_KEYS) {
    const stored = overrides[section]
    if (!isPlainObject(stored)) continue

    const candidate = mergeSection(
      defaults[section] as Record<string, unknown>,
      stored
    )
    // Legacy stored footers predate `pageNumber`: inherit its visibility from
    // `showPageNumber` so numbering keeps working without a data migration.
    if (
      section === 'footer' &&
      !('pageNumber' in stored) &&
      isPlainObject(candidate.pageNumber) &&
      typeof candidate.showPageNumber === 'boolean'
    )
      candidate.pageNumber = {
        ...candidate.pageNumber,
        show: candidate.showPageNumber,
      }
    // Legacy stored totals predate `currencySymbol`: derive the position from
    // `showCurrencySymbol` so hidden symbols stay hidden without a migration.
    // New editors write both together.
    if (section === 'totals') {
      if (
        !('currencySymbol' in stored) &&
        typeof candidate.showCurrencySymbol === 'boolean'
      )
        candidate.currencySymbol = candidate.showCurrencySymbol
          ? 'before'
          : 'none'
      if (
        !('showCurrencySymbol' in stored) &&
        typeof candidate.currencySymbol === 'string'
      )
        candidate.showCurrencySymbol = candidate.currencySymbol !== 'none'
    }
    // A receipt paper size stored for a full-page document degrades the whole
    // section to its default rather than printing an invoice on a till roll.
    if (
      section === 'general' &&
      typeof candidate.paperSize === 'string' &&
      !paperSizeAllowedForDocumentType(candidate.paperSize, documentType)
    )
      continue
    const parsed = shape[section].safeParse(candidate)
    if (parsed.success) resolved[section] = parsed.data
  }

  return resolved as DocumentTemplateSettings
}
