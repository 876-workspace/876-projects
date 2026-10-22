import type {
  CurrencySymbolPosition,
  PlaceholderValues,
} from '@876/core/document-templates'
import { renderTemplateContent } from '@876/core/document-templates'
import { formatMinorUnits, parseDecimalToMinorUnits } from '@876/core/money'

import type {
  TemplatedDocumentAddress,
  TemplatedDocumentLine,
} from '../types'

/**
 * Strips a leading currency prefix ("JMD ", "$", "€ ") from a display string.
 * Only applied when the template hides the currency symbol; amount-in-words
 * is never passed through here.
 */
export function stripCurrencyPrefix(value: string): string {
  return value.replace(/^[^0-9]+/, '')
}

/**
 * Prints a display amount with the template's currency position. `before`
 * keeps the stored prefix (`JMD 1,000.00`), `none` strips it, and `after`
 * moves it behind the digits (`1,000.00 JMD`).
 */
export function formatCurrencyValue(
  value: string,
  position: CurrencySymbolPosition
): string {
  if (position === 'before') return value
  if (position === 'none') return stripCurrencyPrefix(value)
  const prefix = value.match(/^[^0-9-]+/)?.[0] ?? ''
  const symbol = prefix.trim()
  if (!symbol) return value
  return `${value.slice(prefix.length)} ${symbol}`
}

/** True when a display amount carries a non-zero value (`JMD 0.00` hides). */
export function isNonZeroAmount(
  value: string | null | undefined
): boolean {
  if (!value) return false
  return /[1-9]/.test(value.replace(/[^0-9]/g, ''))
}

function groupIntegerPart(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/**
 * Adds two display amounts exactly with bigint arithmetic, preserving the
 * amount's currency prefix and decimal places. Falls back to `amount` when
 * either side cannot be read exactly. Never uses floating point on money.
 */
export function addDisplayAmounts(amount: string, tax: string): string {
  const prefix = amount.match(/^[^0-9-]+/)?.[0] ?? ''
  const numericOf = (input: string): string =>
    input.replace(/^[^0-9-]+/, '').replace(/,/g, '').trim()
  const decimalsOf = (numeric: string): number =>
    numeric.includes('.') ? (numeric.split('.')[1] ?? '').length : 0
  const amountNumeric = numericOf(amount)
  const taxNumeric = numericOf(tax)
  const digits = Math.max(decimalsOf(amountNumeric), decimalsOf(taxNumeric))
  if (digits > 6) return amount
  const amountMinor = parseDecimalToMinorUnits(amountNumeric, digits)
  const taxMinor = parseDecimalToMinorUnits(taxNumeric, digits)
  if (amountMinor === null || taxMinor === null) return amount
  const plain = formatMinorUnits(amountMinor + taxMinor, digits)
  const [whole = '', fraction] = plain.split('.')
  const grouped = groupIntegerPart(whole)
  return `${prefix}${fraction === undefined ? grouped : `${grouped}.${fraction}`}`
}

/** Renders the item cell from `table.itemFormat` with item placeholders. */
export function renderItemCell(
  line: TemplatedDocumentLine,
  itemFormat: string
): string {
  const rendered = renderTemplateContent(itemFormat, {
    'item.name': line.name,
    'item.sku': line.sku ?? null,
    'item.description': line.description ?? null,
  })
  return rendered.trim() ? rendered : line.name
}

/** Renders plain text; newlines become block breaks so each line keeps its own accessible name. */
export function TextLines({ text }: { text: string }) {
  if (!text.includes('\n')) return <>{text}</>
  return (
    <>
      {text.split('\n').map((line, index) => (
        <span key={index} className="d876-doc__text-line">
          {line}
        </span>
      ))}
    </>
  )
}

export function addressValues(
  address: TemplatedDocumentAddress | null | undefined
): PlaceholderValues {
  return {
    'address.line1': address?.line1,
    'address.line2': address?.line2,
    'address.city': address?.city,
    'address.state': address?.state,
    'address.postalCode': address?.postalCode,
    'address.country': address?.country,
  }
}

export function DetailsRow({
  label,
  labelColor,
  value,
}: {
  label: string
  labelColor: string
  value: string
}) {
  return (
    <>
      <dt style={{ color: labelColor }}>{label}</dt>
      <dd className="d876-doc__detail-value">
        <TextLines text={value} />
      </dd>
    </>
  )
}
