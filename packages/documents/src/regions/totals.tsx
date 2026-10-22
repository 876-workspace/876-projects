import type {
  DocumentTemplateSettings,
  LayoutStructure,
} from '@876/core/document-templates'
import { totalsCurrencyPosition } from '@876/core/document-templates'

import type {
  TemplatedDocumentData,
  TemplatedDocumentLine,
} from '../types'
import { formatCurrencyValue, isNonZeroAmount } from './shared'

export function DocumentTotals({
  structure,
  settings,
  document,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  // `full` stretches the totals across the page as a strip; every other
  // layout settles them on the right.
  const totals = settings.totals
  if (!totals.show) return null
  const currency = totalsCurrencyPosition(totals)
  const data = document.totals
  const quantityTotal = totals.showQuantityTotal
    ? sumQuantities(document.lines)
    : null
  const full = structure.totals === 'full'
  return (
    <div
      className={
        full
          ? 'd876-doc__totals-position d876-doc__totals-position--full'
          : 'd876-doc__totals-position'
      }
    >
      <div
        className={
          full
            ? 'd876-doc__totals-list d876-doc__totals-list--full'
            : 'd876-doc__totals-list'
        }
      >
        {data.subtotal ? (
          <TotalsRow
            label={totals.subtotalLabel}
            value={formatCurrencyValue(data.subtotal, currency)}
          />
        ) : null}
        {data.discount ? (
          <TotalsRow
            label={totals.discountLabel}
            value={`−${formatCurrencyValue(data.discount, currency)}`}
          />
        ) : null}
        {data.shipping ? (
          <TotalsRow
            label={totals.shippingLabel}
            value={formatCurrencyValue(data.shipping, currency)}
          />
        ) : null}
        {data.adjustment ? (
          <TotalsRow
            label={totals.adjustmentLabel}
            value={formatCurrencyValue(data.adjustment, currency)}
          />
        ) : null}
        {totals.showTaxableAmount && data.taxableAmount && data.tax ? (
          <TotalsRow
            label={totals.taxableAmountLabel}
            value={formatCurrencyValue(data.taxableAmount, currency)}
          />
        ) : null}
        {data.tax ? (
          <TotalsRow
            label={totals.taxLabel}
            value={formatCurrencyValue(data.tax, currency)}
          />
        ) : null}
        {quantityTotal !== null ? (
          <TotalsRow label={totals.quantityLabel} value={quantityTotal} />
        ) : null}
        {data.total ? (
          <div
            style={{
              fontSize: `${totals.totalStyle.fontSize}pt`,
              color: totals.totalStyle.fontColor,
              backgroundColor: totals.totalStyle.backgroundColor ?? undefined,
            }}
            className="d876-doc__total-emphasis"
          >
            <span>{totals.totalLabel}</span>
            <span className="d876-doc__numeric">
              {formatCurrencyValue(data.total, currency)}
            </span>
          </div>
        ) : null}
        {totals.showPaymentDetails && data.amountCredited ? (
          <TotalsRow
            label={totals.creditsAppliedLabel}
            value={`−${formatCurrencyValue(data.amountCredited, currency)}`}
          />
        ) : null}
        {totals.showPaymentDetails && data.amountPaid ? (
          <TotalsRow
            label={totals.paymentsReceivedLabel}
            value={`−${formatCurrencyValue(data.amountPaid, currency)}`}
          />
        ) : null}
        {isNonZeroAmount(data.refunds) && data.refunds ? (
          <TotalsRow
            label={totals.refundsLabel}
            value={`−${formatCurrencyValue(data.refunds, currency)}`}
          />
        ) : null}
        {isNonZeroAmount(data.writeOff) && data.writeOff ? (
          <TotalsRow
            label={totals.writeOffLabel}
            value={`−${formatCurrencyValue(data.writeOff, currency)}`}
          />
        ) : null}
        {isNonZeroAmount(data.retention) && data.retention ? (
          <TotalsRow
            label={totals.retentionLabel}
            value={`−${formatCurrencyValue(data.retention, currency)}`}
          />
        ) : null}
        {data.balanceDue ? (
          <div
            style={{
              fontSize: `${totals.balanceDueStyle.fontSize}pt`,
              color: totals.balanceDueStyle.fontColor,
              backgroundColor:
                totals.balanceDueStyle.backgroundColor ?? undefined,
            }}
            className="d876-doc__total-emphasis"
          >
            <span>{totals.balanceDueLabel}</span>
            <span className="d876-doc__numeric">
              {formatCurrencyValue(data.balanceDue, currency)}
            </span>
          </div>
        ) : null}
        {totals.showAmountInWords && data.amountInWords ? (
          <p className="d876-doc__words">{data.amountInWords}</p>
        ) : null}
        {totals.showTaxSummary && document.taxSummary.length > 0 ? (
          <div className="d876-doc__summary-space">
            {document.taxSummary.map((row, index) => (
              <TotalsRow
                key={index}
                label={row.rate ? `${row.label} (${row.rate})` : row.label}
                value={formatCurrencyValue(row.amount, currency)}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function TotalsRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="d876-doc__total-row">
      <span>{label}</span>
      <span className="d876-doc__numeric">{value}</span>
    </div>
  )
}

function sumQuantities(lines: TemplatedDocumentLine[]): string {
  const total = lines.reduce((sum, line) => {
    const parsed = Number.parseFloat(line.quantity)
    return Number.isFinite(parsed) ? sum + parsed : sum
  }, 0)
  return Number.isInteger(total)
    ? String(total)
    : String(Math.round(total * 100) / 100)
}
