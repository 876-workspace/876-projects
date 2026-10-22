import type {
  DocumentTemplateSettings,
  LayoutStructure,
} from '@876/core/document-templates'
import {
  renderTemplateContent,
  totalsCurrencyPosition,
} from '@876/core/document-templates'

import type { TemplatedDocumentData } from '../types'
import { addressValues, formatCurrencyValue } from './shared'

export function DocumentHeader({
  structure,
  settings,
  document,
  accent,
  imageUrls,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  accent: string
  imageUrls?: Record<string, string>
}) {
  if (structure.header === 'band') {
    return (
      <ElegantBand settings={settings} document={document} accent={accent} />
    )
  }
  return (
    <StandardHead
      structure={structure}
      settings={settings}
      document={document}
      accent={accent}
      imageUrls={imageUrls}
    />
  )
}

function StandardHead({
  structure,
  settings,
  document,
  accent,
  imageUrls,
}: {
  structure: LayoutStructure
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  accent: string
  imageUrls?: Record<string, string>
}) {
  if (structure.header === 'margin') {
    return (
      <header>
        <TitleBlock settings={settings} document={document} />
      </header>
    )
  }
  if (structure.header === 'counter') {
    return (
      <header className="d876-doc__counter-head">
        <span aria-hidden />
        <TitleBlock settings={settings} document={document} center />
        <div className="d876-doc__right-at-wide">
          <OrganizationBlock settings={settings} document={document} />
        </div>
      </header>
    )
  }
  if (structure.header === 'split') {
    return (
      <header>
        <div className="d876-doc__split-head">
          <OrgLogo settings={settings} document={document} />
          <div className="d876-doc__right-at-wide">
            <OrgText settings={settings} document={document} />
          </div>
        </div>
        <TitleBlock settings={settings} document={document} center ruleColor={accent} />
      </header>
    )
  }
  const org = <OrganizationBlock settings={settings} document={document} />
  const title = (
    <TitleBlock
      settings={settings}
      document={document}
      alignRight={!structure.receipt}
    />
  )
  if (structure.receipt || structure.header === 'centered') {
    return (
      <header className="d876-doc__centered-head">
        {org}
        <div className="d876-doc__spaced-top">{title}</div>
      </header>
    )
  }
  if (structure.header === 'title-left') {
    return (
      <header className="d876-doc__head-row">
        {title}
        <div className="d876-doc__right-at-wide">{org}</div>
      </header>
    )
  }
  return (
    <header className="d876-doc__head-row">
      {org}
      {title}
    </header>
  )
}

function ElegantBand({
  settings,
  document,
  accent,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  accent: string
}) {
  const org = settings.organization
  const seller = document.seller
  const addressText = org.showAddress
    ? renderTemplateContent(org.addressFormat, {
        'organization.name': seller.name,
        'organization.email': seller.email,
        'organization.phone': seller.phone,
        'organization.website': seller.website,
        'organization.taxId': seller.taxId,
        ...addressValues(seller.address),
      })
    : ''
  return (
    <header
      style={{ backgroundColor: accent }}
      className="d876-doc__light-text"
    >
      <div className="d876-doc__accent-band-inner">
        <div>
          {org.showLogo && document.seller.logoUrl ? (
            <img
              src={document.seller.logoUrl}
              alt=""
              style={{ height: org.logoHeight }}
              className="d876-doc__band-logo"
            />
          ) : null}
          {org.showName ? (
            <p
              style={{
                fontSize: `${org.name.fontSize}pt`,
                color: '#ffffff',
              }}
              className="d876-doc__strong"
            >
              {document.seller.name}
            </p>
          ) : null}
          {addressText ? (
            <div className="d876-doc__band-contact">
              {addressText.split('\n').map((line, index) => (
                <p key={index}>{line}</p>
              ))}
            </div>
          ) : null}
          <SellerContactLines seller={seller} light />
        </div>
        <TitleBlock settings={settings} document={document} alignRight light />
      </div>
    </header>
  )
}

function OrganizationBlock({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  return (
    <div>
      <OrgLogo settings={settings} document={document} />
      <OrgText settings={settings} document={document} />
    </div>
  )
}

function OrgLogo({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  const org = settings.organization
  const seller = document.seller
  if (!org.showLogo || !seller.logoUrl) return null
  return (
    <img
      src={seller.logoUrl}
      alt=""
      style={{ height: org.logoHeight }}
      className="d876-doc__logo"
    />
  )
}

function OrgText({
  settings,
  document,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
}) {
  const org = settings.organization
  const seller = document.seller
  const addressText = org.showAddress
    ? renderTemplateContent(org.addressFormat, {
        'organization.name': seller.name,
        'organization.email': seller.email,
        'organization.phone': seller.phone,
        'organization.website': seller.website,
        'organization.taxId': seller.taxId,
        ...addressValues(seller.address),
      })
    : ''
  return (
    <>
      {org.showName ? (
        <p
          style={{
            fontSize: `${org.name.fontSize}pt`,
            color: org.name.fontColor,
          }}
          className="d876-doc__strong"
        >
          {seller.name}
        </p>
      ) : null}
      {addressText ? (
        <div className="d876-doc__contact">
          {addressText.split('\n').map((line, index) => (
            <p key={index}>{line}</p>
          ))}
        </div>
      ) : null}
      <SellerContactLines seller={seller} />
    </>
  )
}

function SellerContactLines({
  seller,
  light,
}: {
  seller: TemplatedDocumentData['seller']
  light?: boolean
}) {
  const contacts = [
    seller.email,
    seller.phone,
    seller.website,
    seller.taxId,
  ].filter((value): value is string => Boolean(value))
  if (contacts.length === 0) return null
  return (
    <div
      style={light ? { color: '#ffffff' } : undefined}
      className="d876-doc__contact"
    >
      {contacts.map((contact) => (
        <p key={contact}>{contact}</p>
      ))}
    </div>
  )
}

export function MarginSidebar({
  settings,
  document,
  accent,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  accent: string
}) {
  const seller = document.seller
  const contacts = [seller.email, seller.phone, seller.website, seller.taxId].filter(
    (value): value is string => Boolean(value)
  )
  return (
    <aside
      style={{ backgroundColor: accent }}
      className="d876-doc__margin-bar"
      aria-label={seller.name}
    >
      {settings.organization.showName ? (
        <p className="d876-doc__margin-name">{seller.name}</p>
      ) : null}
      {contacts.map((contact) => (
        <p key={contact} className="d876-doc__margin-contact">
          {contact}
        </p>
      ))}
    </aside>
  )
}

function TitleBlock({
  settings,
  document,
  alignRight,
  light,
  center,
  ruleColor,
}: {
  settings: DocumentTemplateSettings
  document: TemplatedDocumentData
  alignRight?: boolean
  light?: boolean
  center?: boolean
  ruleColor?: string
}) {
  const details = settings.documentDetails
  const balance = document.totals.balanceDue
  return (
    <div
      className={
        center
          ? 'd876-doc__title-center'
          : alignRight
            ? 'd876-doc__right-at-wide'
            : undefined
      }
    >
      {details.showTitle ? (
        <p
          style={{
            fontSize: `${details.titleStyle.fontSize}pt`,
            color: light ? '#ffffff' : details.titleStyle.fontColor,
          }}
          className="d876-doc__heading"
        >
          {details.title}
        </p>
      ) : null}
      {center && ruleColor && details.showTitle ? (
        <span
          aria-hidden
          style={{ backgroundColor: ruleColor }}
          className="d876-doc__title-rule"
        />
      ) : null}
      {details.copyLabel.show ? (
        <p
          style={{ fontSize: `${details.copyLabel.fontSize}pt` }}
          className="d876-doc__copy-label"
        >
          {details.copyLabel.text}
        </p>
      ) : null}
      {details.showPhone && document.seller.phone ? (
        <p className="d876-doc__contact">
          {details.contactLabels.phone}: {document.seller.phone}
        </p>
      ) : null}
      {balance && details.showBalanceDue ? (
        <div className="d876-doc__spaced-top">
          <p
            style={{ color: settings.general.labelColor }}
            className="d876-doc__section-label"
          >
            {settings.totals.balanceDueLabel}
          </p>
          <p className="d876-doc__balance-amount">
            {formatCurrencyValue(
              balance,
              totalsCurrencyPosition(settings.totals)
            )}
          </p>
        </div>
      ) : null}
    </div>
  )
}
