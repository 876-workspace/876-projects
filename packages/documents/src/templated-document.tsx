import React, { type CSSProperties, type ReactNode } from 'react'
import type { Branding } from '@876/core/branding'
import { POWERED_BY_876_LABEL, brandTokens } from '@876/core/branding'
import type {
  DocumentTemplateLayoutKey,
  DocumentTemplateSettings,
  DocumentTemplateType,
  LayoutStructure,
} from '@876/core/document-templates'
import {
  DOCUMENT_TEMPLATE_FONTS,
  footerPageNumberVisible,
  layoutStructure,
  renderPageNumberFormat,
  renderTemplateContent,
  type PlaceholderValues,
} from '@876/core/document-templates'

import { backgroundPatternStyle } from './background-patterns'
import { DocumentDetails } from './regions/details'
import { DocumentHeader, MarginSidebar } from './regions/header'
import { DocumentItemsTable } from './regions/items-table'
import { addressValues, DetailsRow, TextLines } from './regions/shared'
import { DocumentTotals } from './regions/totals'
import type { DocumentStatusTone, TemplatedDocumentData } from './types'

export interface TemplatedDocumentProps {
  documentType: DocumentTemplateType
  layout: DocumentTemplateLayoutKey
  /** Already resolved. */
  settings: DocumentTemplateSettings
  /** Already resolved. */
  branding: Branding
  document: TemplatedDocumentData
  /** Resolved image URLs keyed by Storage file id. Missing → not rendered. */
  imageUrls?: Record<string, string>
  status?: ReactNode
  footerSlot?: ReactNode
  pdfMode?: boolean
}

const FONT_STACKS: Record<(typeof DOCUMENT_TEMPLATE_FONTS)[number], string> = {
  inter: 'Inter, ui-sans-serif, system-ui, sans-serif',
  roboto: 'Roboto, ui-sans-serif, system-ui, sans-serif',
  'open-sans': "'Open Sans', ui-sans-serif, system-ui, sans-serif",
  lato: 'Lato, ui-sans-serif, system-ui, sans-serif',
  'noto-sans': "'Noto Sans', ui-sans-serif, system-ui, sans-serif",
  merriweather: 'Merriweather, Georgia, serif',
  'source-serif': "'Source Serif 4', Georgia, serif",
  'ubuntu-mono': "'Ubuntu Mono', ui-monospace, monospace",
}

const PAPER_WIDTHS: Record<string, { portrait: string; landscape: string }> = {
  a4: { portrait: '210mm', landscape: '297mm' },
  a5: { portrait: '148mm', landscape: '210mm' },
  letter: { portrait: '8.5in', landscape: '11in' },
  'receipt-80mm': { portrait: '80mm', landscape: '80mm' },
  'receipt-58mm': { portrait: '58mm', landscape: '58mm' },
  'receipt-104mm': { portrait: '104mm', landscape: '104mm' },
}
const PAPER_HEIGHTS: Record<string, { portrait: string; landscape: string }> = {
  a4: { portrait: '297mm', landscape: '210mm' },
  a5: { portrait: '210mm', landscape: '148mm' },
  letter: { portrait: '11in', landscape: '8.5in' },
}

const BACKGROUND_POSITIONS: Record<string, string> = {
  center: 'center',
  'top-left': 'left top',
  'top-right': 'right top',
  'bottom-left': 'left bottom',
  'bottom-right': 'right bottom',
  tile: 'left top',
  stretch: 'center',
  fit: 'center',
}

/** `stretch` fills the page exactly; `fit` contains the whole image. */
const BACKGROUND_SIZES: Record<string, string> = {
  stretch: '100% 100%',
  fit: 'contain',
}

function documentPlaceholders(
  document: TemplatedDocumentData
): PlaceholderValues {
  return {
    'organization.name': document.seller.name,
    'organization.email': document.seller.email,
    'organization.phone': document.seller.phone,
    'organization.website': document.seller.website,
    'organization.taxId': document.seller.taxId,
    'customer.name': document.recipient.name,
    'customer.email': document.recipient.email,
    ...addressValues(document.recipient.billingAddress),
    'document.number': document.details.number,
    'document.date': document.details.date,
    'page.number': '1',
    'page.count': '1',
  }
}

export function TemplatedDocument({
  documentType,
  layout,
  settings,
  branding,
  document,
  imageUrls,
  status,
  footerSlot,
  pdfMode = false,
}: TemplatedDocumentProps) {
  const general = settings.general
  const accent = general.accentColor ?? 'var(--brand-accent)'
  const paper = PAPER_WIDTHS[general.paperSize] ?? PAPER_WIDTHS.a4
  const backgroundImageUrl = general.backgroundImageFileId
    ? imageUrls?.[general.backgroundImageFileId]
    : undefined
  // Patterns need a concrete colour (they are baked into an SVG), so a null
  // template accent resolves to the organization's brand accent here.
  const patternColor = general.accentColor ?? branding.accentColor
  const structure = layoutStructure(layout)

  const baseStyle: CSSProperties = {
    maxWidth: paper[general.orientation],
    backgroundColor: general.backgroundColor,
    color: general.fontColor,
    fontFamily: FONT_STACKS[general.fontFamily],
    fontSize: `${general.fontSize}pt`,
    padding: `${general.margins.top}in ${general.margins.right}in ${general.margins.bottom}in ${general.margins.left}in`,
    ...(general.includePaymentStub &&
    documentType === 'invoice' &&
    PAPER_HEIGHTS[general.paperSize]
      ? {
          display: 'flex',
          flexDirection: 'column',
          minHeight: `calc(${PAPER_HEIGHTS[general.paperSize][general.orientation]} - ${general.margins.top + general.margins.bottom}in)`,
        }
      : null),
    ...(backgroundImageUrl
      ? {
          backgroundImage: `url(${backgroundImageUrl})`,
          backgroundPosition:
            BACKGROUND_POSITIONS[general.backgroundImagePosition] ?? 'center',
          backgroundRepeat:
            general.backgroundImagePosition === 'tile' ? 'repeat' : 'no-repeat',
          backgroundSize:
            BACKGROUND_SIZES[general.backgroundImagePosition] ?? undefined,
        }
      : backgroundPatternStyle(
          general.backgroundPattern,
          general.backgroundPatternOpacity,
          patternColor
        )),
  }
  // Custom properties ride along as extra (non-fresh) props, so no cast is
  // needed to satisfy CSSProperties.
  const rootStyle: CSSProperties = Object.assign(
    baseStyle,
    brandTokens(branding),
    {
      '--document-accent': accent,
      // Anchors the optional status stamp to the page corner.
      position: 'relative',
    }
  )

  const values = documentPlaceholders(document)
  const watermark = structure.titleStyle === 'watermark'
  // Only `tight` density adds a class; `compact` layouts render without one.
  // Built as a list: a formatter trims whitespace inside className literals,
  // which once fused `d876-doc__paper` with the margin class.
  const paperClassName = [
    'd876-doc',
    'd876-doc__paper',
    structure.density === 'tight' ? 'd876-doc__density-tight' : null,
    structure.header === 'margin' ? 'd876-doc__has-margin' : null,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <article
      data-layout={layout}
      data-document-type={documentType}
      style={rootStyle}
      className={paperClassName}
    >
      {watermark ? (
        <span
          aria-hidden
          style={{ backgroundColor: accent }}
          className="d876-doc__top-rule"
        />
      ) : null}
      {structure.header === 'margin' ? (
        <MarginSidebar
          settings={settings}
          document={document}
          accent={accent}
        />
      ) : null}
      {watermark && settings.documentDetails.showTitle ? (
        <p aria-hidden className="d876-doc__watermark">
          {settings.documentDetails.title}
        </p>
      ) : null}
      {status}
      {settings.documentDetails.statusStamp.show && document.status ? (
        <StatusStamp
          label={document.status.label}
          tone={document.status.tone}
        />
      ) : null}
      <DocumentHeader
        structure={structure}
        settings={settings}
        document={document}
        accent={accent}
        imageUrls={imageUrls}
      />
      <HeaderBlock
        settings={settings}
        values={values}
        imageUrls={imageUrls}
        patternColor={patternColor}
      />
      <DocumentDetails
        structure={structure}
        settings={settings}
        document={document}
      />
      <AttentionBlock settings={settings} values={values} />
      <DocumentItemsTable
        structure={structure}
        settings={settings}
        document={document}
        accent={accent}
      />
      {document.statement ? null : (
        <DocumentTotals
          structure={structure}
          settings={settings}
          document={document}
        />
      )}
      <ExtraBlocks
        settings={settings}
        document={document}
        imageUrls={imageUrls}
      />
      {structure.approvalBoxes ? <ApprovalBoxes /> : null}
      {general.includePaymentStub && documentType === 'invoice' ? (
        <PaymentStub document={document} settings={settings} />
      ) : null}
      <AnnexureContentBlock settings={settings} values={values} />
      <FooterBlock
        structure={structure}
        settings={settings}
        document={document}
        values={values}
        pdfMode={pdfMode}
        imageUrls={imageUrls}
        patternColor={patternColor}
      />
      {footerSlot}
      {branding.showPoweredBy ? (
        <p className="d876-doc__powered-by">{POWERED_BY_876_LABEL}</p>
      ) : null}
    </article>
  )
}

function StatusStamp({
  label,
  tone,
}: {
  label: string
  tone: DocumentStatusTone
}) {
  const modifier =
    tone === 'overdue'
      ? 'd876-doc__stamp--destructive'
      : tone === 'void' || tone === 'draft'
        ? 'd876-doc__stamp--muted'
        : 'd876-doc__stamp--success'
  return (
    <p
      aria-label={`Status: ${label}`}
      className={`d876-doc__stamp ${modifier}`}
    >
      {label}
    </p>
  )
}

function AttentionBlock({
  settings,
  values,
}: {
  settings: DocumentTemplateSettings
  values: PlaceholderValues
}) {
  const text = renderTemplateContent(settings.documentDetails.attention, values)
  if (!text.trim()) return null
  return (
    <div className="d876-doc__spaced-top">
      {text.split('\n').map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  )
}

/**
 * A patterned band needs room to read as a band: inner padding so text does
 * not sit on the pattern's edge, and a height of its own when it has no text.
 */
function patternedBandSpacing(text: string): CSSProperties {
  return {
    padding: '0.5rem 0.75rem',
    ...(text.trim() ? null : { minHeight: '3rem' }),
  }
}

function HeaderBlock({
  settings,
  values,
  imageUrls,
  patternColor,
}: {
  settings: DocumentTemplateSettings
  values: PlaceholderValues
  imageUrls?: Record<string, string>
  patternColor: string
}) {
  const header = settings.header
  const text = renderTemplateContent(header.content, values)
  if (
    !header.show ||
    (!text.trim() &&
      !header.backgroundImageFileId &&
      header.backgroundPattern === 'none')
  )
    return null
  const backgroundImage = header.backgroundImageFileId
    ? imageUrls?.[header.backgroundImageFileId]
    : undefined
  return (
    <div
      style={{
        fontSize: `${header.fontSize}pt`,
        color: header.fontColor,
        backgroundColor: header.backgroundColor ?? undefined,
        ...(backgroundImage
          ? { backgroundImage: `url(${backgroundImage})` }
          : backgroundPatternStyle(
              header.backgroundPattern,
              header.backgroundPatternOpacity,
              patternColor
            )),
        ...(!backgroundImage && header.backgroundPattern !== 'none'
          ? patternedBandSpacing(text)
          : null),
      }}
      className="d876-doc__spaced-top"
    >
      {text.split('\n').map((line, index) => (
        <p key={index}>{line}</p>
      ))}
    </div>
  )
}

function ExtraBlocks({
  settings,
  document,
  imageUrls,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  imageUrls?: Record<string, string>
}) {
  const other = settings.otherDetails
  const signatureUrl = other.signature.imageFileId
    ? imageUrls?.[other.signature.imageFileId]
    : undefined
  const additionalSignatureUrl = other.additionalSignature.imageFileId
    ? imageUrls?.[other.additionalSignature.imageFileId]
    : undefined
  return (
    <div className="d876-doc__extras">
      {other.notes.show && document.notes ? (
        <section>
          <h2
            className="d876-doc__strong"
            style={{ fontSize: `${other.notes.fontSize}pt` }}
          >
            {other.notes.label}
          </h2>
          <div
            className="d876-doc__prose"
            style={{ fontSize: `${other.notes.fontSize}pt` }}
          >
            <TextLines text={document.notes} />
          </div>
        </section>
      ) : null}
      {other.terms.show && document.terms ? (
        <section>
          <h2
            className="d876-doc__strong"
            style={{ fontSize: `${other.terms.fontSize}pt` }}
          >
            {other.terms.label}
          </h2>
          <div
            className="d876-doc__prose"
            style={{ fontSize: `${other.terms.fontSize}pt` }}
          >
            <TextLines text={document.terms} />
          </div>
        </section>
      ) : null}
      {other.showPaymentOptions && document.paymentOptions.length > 0 ? (
        <section>
          <h2 className="d876-doc__strong">{other.paymentOptionsLabel}</h2>
          <ul className="d876-doc__list">
            {document.paymentOptions.map((option, index) => (
              <li key={index}>{option}</li>
            ))}
          </ul>
        </section>
      ) : null}
      {other.showBankDetails && document.bankDetails.length > 0 ? (
        <section>
          <h2 className="d876-doc__strong">{other.bankDetailsLabel}</h2>
          <dl className="d876-doc__bank-grid">
            {document.bankDetails.map((row, index) => (
              <DetailsRow
                key={index}
                label={row.label}
                labelColor={settings.general.labelColor}
                value={row.value}
              />
            ))}
          </dl>
        </section>
      ) : null}
      {other.showQrCode && document.qrCodeUrl ? (
        <img
          src={document.qrCodeUrl}
          alt={other.qrCodeLabel}
          className="d876-doc__qr-code"
        />
      ) : null}
      {other.showPaymentLink && document.paymentUrl ? (
        <section>
          <a href={document.paymentUrl} className="d876-doc__payment-link">
            {other.paymentLinkLabel}
          </a>
        </section>
      ) : null}
      {other.signature.show || other.additionalSignature.show ? (
        <div className="d876-doc__signatures">
          {other.signature.show ? (
            <section>
              <p className="d876-doc__signature-label">
                {other.signature.label}
              </p>
              {signatureUrl ? (
                <img
                  src={signatureUrl}
                  alt={other.signature.label}
                  className="d876-doc__signature-image"
                />
              ) : null}
            </section>
          ) : null}
          {other.additionalSignature.show ? (
            <section>
              <p className="d876-doc__signature-label">
                {other.additionalSignature.label}
              </p>
              {additionalSignatureUrl ? (
                <img
                  src={additionalSignatureUrl}
                  alt={other.additionalSignature.label}
                  className="d876-doc__signature-image"
                />
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

function ApprovalBoxes() {
  return (
    <section aria-label="Approvals" className="d876-doc__approvals">
      {['Prepared by', 'Checked by', 'Approved by'].map((role) => (
        <div key={role} className="d876-doc__approval-cell">
          <p className="d876-doc__approval-role">{role}</p>
          <p className="d876-doc__approval-line" aria-hidden />
          <p className="d876-doc__approval-date">Signature & date</p>
        </div>
      ))}
    </section>
  )
}

/**
 * Written annexure (clauses, by-laws) on its own final page, ahead of the
 * uploaded annexure files the renderer appends after the document.
 */
function AnnexureContentBlock({
  settings,
  values,
}: {
  settings: DocumentTemplateSettings
  values: PlaceholderValues
}) {
  const text = renderTemplateContent(
    settings.otherDetails.annexureContent,
    values
  )
  if (!text.trim()) return null
  return (
    <section className="d876-doc__annexure-page">
      <div className="d876-doc__prose">
        <TextLines text={text} />
      </div>
    </section>
  )
}

function PaymentStub({
  document,
  settings,
}: {
  document: TemplatedDocumentData
  settings: DocumentTemplateSettings
}) {
  return (
    <section className="d876-doc__payment-stub">
      <p className="d876-doc__strong">{document.recipient.name}</p>
      {document.details.number ? (
        <p>
          {settings.labels.paymentStubDocument} {document.details.number}
        </p>
      ) : null}
      {document.details['due-date'] ? (
        <p>
          {settings.labels.paymentStubDueDate} {document.details['due-date']}
        </p>
      ) : null}
      {document.totals.balanceDue ? (
        <p className="d876-doc__numeric">
          {settings.labels.paymentStubAmountDue} {document.totals.balanceDue}
        </p>
      ) : null}
      <p className="d876-doc__spaced-top">
        {settings.labels.paymentStubAmountEnclosed}:{' '}
        <span className="d876-doc__stub-line" />
      </p>
    </section>
  )
}

function FooterBlock({
  structure,
  settings,
  document,
  values,
  pdfMode,
  imageUrls,
  patternColor,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  values: PlaceholderValues
  pdfMode: boolean
  imageUrls?: Record<string, string>
  patternColor: string
}) {
  const footer = settings.footer
  const showNumber = footerPageNumberVisible(footer)
  if (!footer.show) return null
  if (pdfMode && (showNumber || /%page\.(number|count)%/.test(footer.content)))
    return null
  const text = renderTemplateContent(
    footer.content,
    pdfMode
      ? {
          ...values,
          'page.number': '__PAGE_NUMBER__',
          'page.count': '__PAGE_COUNT__',
        }
      : values
  )
  if (
    !text.trim() &&
    !showNumber &&
    !footer.backgroundImageFileId &&
    footer.backgroundPattern === 'none'
  )
    return null
  const backgroundImage = footer.backgroundImageFileId
    ? imageUrls?.[footer.backgroundImageFileId]
    : undefined
  const contactLine = structure.footerContact
    ? [
        document.seller.phone,
        document.seller.email,
        document.seller.website,
      ].filter((value): value is string => Boolean(value))
    : []
  return (
    <div
      style={{
        fontSize: `${footer.fontSize}pt`,
        color: footer.fontColor,
        backgroundColor: footer.backgroundColor ?? undefined,
        ...(backgroundImage
          ? { backgroundImage: `url(${backgroundImage})` }
          : backgroundPatternStyle(
              footer.backgroundPattern,
              footer.backgroundPatternOpacity,
              patternColor
            )),
        ...(!backgroundImage && footer.backgroundPattern !== 'none'
          ? patternedBandSpacing(text)
          : null),
      }}
      className="d876-doc__spaced-bottom"
    >
      {contactLine.length > 0 ? (
        <p className="d876-doc__footer-contact">{contactLine.join('  •  ')}</p>
      ) : null}
      {text
        .split('\n')
        .filter((line) => line.trim() !== '')
        .map((line, index) => (
          <p key={index}>
            {pdfMode
              ? line
                  .split(/(__PAGE_NUMBER__|__PAGE_COUNT__)/g)
                  .map((part, partIndex) =>
                    part === '__PAGE_NUMBER__' ? (
                      <span key={partIndex} className="pageNumber" />
                    ) : part === '__PAGE_COUNT__' ? (
                      <span key={partIndex} className="totalPages" />
                    ) : (
                      part
                    )
                  )
              : line}
          </p>
        ))}
      {showNumber && !pdfMode && footer.pageNumber.format.trim() ? (
        <p style={{ textAlign: footer.pageNumber.position }}>
          {renderPageNumberFormat(footer.pageNumber.format, {
            page: '1',
            pages: '1',
            number: values['document.number'] ?? '',
          })}
        </p>
      ) : null}
    </div>
  )
}

export { TemplatedDocumentStyles } from './styles'
