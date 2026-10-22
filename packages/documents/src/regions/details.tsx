import type {
  DocumentTemplateSettings,
  LayoutStructure,
} from '@876/core/document-templates'
import { renderTemplateContent } from '@876/core/document-templates'

import type {
  TemplatedDocumentCustomField,
  TemplatedDocumentData,
} from '../types'
import { addressValues, DetailsRow, TextLines } from './shared'

function visibleCustomFields(
  settings: DocumentTemplateSettings,
  document: TemplatedDocumentData
): TemplatedDocumentCustomField[] {
  if (!settings.documentDetails.showCustomFields) return []
  return document.detailsCustomFields ?? []
}

export function DocumentDetails({
  structure,
  settings,
  document,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  if (structure.details === 'strip') {
    const centered = structure.header === 'centered'
    return (
      <section>
        <div
          className={
            centered ? 'd876-doc__customer-centered' : 'd876-doc__stack-large'
          }
        >
          <CustomerBlock settings={settings} document={document} />
        </div>
        <StripDetailsBlock settings={settings} document={document} />
      </section>
    )
  }
  if (structure.details === 'panel') {
    return (
      <section className="d876-doc__party-grid">
        <CustomerBlock settings={settings} document={document} />
        <PanelDetailsBlock settings={settings} document={document} />
      </section>
    )
  }
  if (structure.details === 'below-bill-to') {
    return (
      <section className="d876-doc__stack-large">
        <CustomerBlock settings={settings} document={document} />
        <DetailsBlock
          settings={settings}
          document={document}
          structure={structure}
        />
      </section>
    )
  }
  return (
    <section
      className={
        structure.receipt
          ? 'd876-doc__narrow-party-grid'
          : 'd876-doc__party-grid'
      }
    >
      <CustomerBlock settings={settings} document={document} />
      <DetailsBlock
        settings={settings}
        document={document}
        structure={structure}
      />
    </section>
  )
}

function StripDetailsBlock({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  const rows = settings.documentDetails.fields.filter(
    (field) => field.show && document.details[field.key]
  )
  const custom = visibleCustomFields(settings, document)
  if (rows.length === 0 && custom.length === 0) return null
  return (
    <dl className="d876-doc__strip-details">
      {rows.map((field) => (
        <div key={field.key} className="d876-doc__strip-cell">
          <dt style={{ color: settings.general.labelColor }}>{field.label}</dt>
          <dd className="d876-doc__detail-value">
            <TextLines text={document.details[field.key] ?? ''} />
          </dd>
        </div>
      ))}
      {custom.map((field) => (
        <div key={field.key} className="d876-doc__strip-cell">
          <dt style={{ color: settings.general.labelColor }}>{field.label}</dt>
          <dd className="d876-doc__detail-value">
            <TextLines text={field.value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function PanelDetailsBlock({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  const rows = settings.documentDetails.fields.filter(
    (field) => field.show && document.details[field.key]
  )
  const custom = visibleCustomFields(settings, document)
  if (rows.length === 0 && custom.length === 0) return null
  return (
    <dl className="d876-doc__panel-details">
      {rows.map((field) => (
        <div key={field.key} className="d876-doc__panel-row">
          <dt style={{ color: settings.general.labelColor }}>{field.label}</dt>
          <dd className="d876-doc__detail-value">
            <TextLines text={document.details[field.key] ?? ''} />
          </dd>
        </div>
      ))}
      {custom.map((field) => (
        <div key={field.key} className="d876-doc__panel-row">
          <dt style={{ color: settings.general.labelColor }}>{field.label}</dt>
          <dd className="d876-doc__detail-value">
            <TextLines text={field.value} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function CustomerBlock({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  const customer = settings.customer
  const recipient = document.recipient
  return (
    <div className="d876-doc__stack-large">
      {customer.showBillTo ? (
        <section>
          <h2
            style={{ color: settings.general.labelColor }}
            className="d876-doc__section-label"
          >
            {customer.billToLabel}
          </h2>
          <div className="d876-doc__recipient-details">
            <p
              style={{
                fontSize: `${customer.name.fontSize}pt`,
                color: customer.name.fontColor,
              }}
              className="d876-doc__strong"
            >
              {recipient.name}
            </p>
            {renderTemplateContent(customer.billingAddressFormat, {
              'customer.name': recipient.name,
              'customer.email': recipient.email,
              ...addressValues(recipient.billingAddress),
            })
              .split('\n')
              .map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            {recipient.email ? <p>{recipient.email}</p> : null}
            {recipient.phone ? <p>{recipient.phone}</p> : null}
          </div>
        </section>
      ) : null}
      {customer.showShipTo ? (
        <section>
          <h2
            style={{ color: settings.general.labelColor }}
            className="d876-doc__section-label"
          >
            {customer.shipToLabel}
          </h2>
          <div className="d876-doc__recipient-details">
            {renderTemplateContent(customer.shippingAddressFormat, {
              'customer.name': recipient.name,
              'customer.email': recipient.email,
              ...addressValues(recipient.shippingAddress),
            })
              .split('\n')
              .map((line, index) => (
                <p key={index}>{line}</p>
              ))}
          </div>
        </section>
      ) : null}
    </div>
  )
}

function DetailsBlock({
  settings,
  document,
  structure,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  structure: LayoutStructure
}) {
  const details = settings.documentDetails
  const grid = structure.details === 'grid'
  const rows = details.fields.filter(
    (field) => field.show && document.details[field.key]
  )
  const custom = visibleCustomFields(settings, document)
  if (rows.length === 0 && custom.length === 0) return null
  return (
    <dl
      data-spreadsheet={grid ? 'true' : undefined}
      className={
        grid ? 'd876-doc__spreadsheet-details' : 'd876-doc__details-grid'
      }
    >
      {rows.map((field) =>
        grid ? (
          <div key={field.key} className="d876-doc__spreadsheet-row">
            <dt style={{ color: settings.general.labelColor }}>
              {field.label}
            </dt>
            <dd className="d876-doc__detail-value">
              <TextLines text={document.details[field.key] ?? ''} />
            </dd>
          </div>
        ) : (
          <DetailsRow
            key={field.key}
            label={field.label}
            labelColor={settings.general.labelColor}
            value={document.details[field.key] ?? ''}
          />
        )
      )}
      {custom.map((field) =>
        grid ? (
          <div key={field.key} className="d876-doc__spreadsheet-row">
            <dt style={{ color: settings.general.labelColor }}>
              {field.label}
            </dt>
            <dd className="d876-doc__detail-value">
              <TextLines text={field.value} />
            </dd>
          </div>
        ) : (
          <DetailsRow
            key={field.key}
            label={field.label}
            labelColor={settings.general.labelColor}
            value={field.value}
          />
        )
      )}
    </dl>
  )
}
