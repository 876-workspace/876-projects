import Link from 'next/link'
import type { ReactNode } from 'react'
import type { DocsPublicationDetail } from '@876/projects/contracts'

import { errorReferenceHref } from '../docs-endpoint-contract.js'
import {
  SDK_DELIVERY_TEXT,
  docsKeyHref,
  type DocsSdkMethodContract,
  type DocsSdkTypeContract,
} from '../docs-sdk-reference.js'

function Section({
  id,
  title,
  children,
}: {
  id: string
  title: string
  children: ReactNode
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="mt-6" id={id}>
      <h2 id={`${id}-heading`} className="text-fg text-body font-semibold">
        {title}
      </h2>
      {children}
    </section>
  )
}

function TypeText({
  type,
  pageKey,
  base,
}: {
  type: string
  pageKey: string | null
  base: string
}) {
  const code = <code className="font-mono text-[0.85em] break-all">{type}</code>
  return pageKey ? (
    <Link
      href={docsKeyHref(base, pageKey)}
      className="hover:underline"
      data-type-link={pageKey}
    >
      {code}
    </Link>
  ) : (
    code
  )
}

function Gap() {
  return (
    <p className="text-fg-muted text-small mt-2 italic">Not documented yet</p>
  )
}

/**
 * An SDK method page's reference (D05): the qualified call, its signature,
 * parameters and return type linked to type pages, how the result arrives,
 * its errors and the endpoint it calls.
 */
export function DocsSdkMethod({
  contract,
  base,
}: {
  contract: DocsSdkMethodContract
  base: string
}) {
  return (
    <div data-testid="docs-sdk-method">
      <p
        className="text-small mt-2 font-mono break-all"
        data-testid="docs-sdk-call"
      >
        {contract.qualifiedName}
      </p>
      {contract.signature ? (
        <pre className="bg-fg/[0.04] border-line text-small mt-3 overflow-x-auto rounded-md border p-3 font-mono">
          {contract.signature}
        </pre>
      ) : null}
      <Section id="sdk-parameters" title="Parameters">
        {contract.parameters.length ? (
          <ul className="divide-line border-line mt-3 divide-y rounded-md border">
            {contract.parameters.map((parameter) => (
              <li
                key={parameter.name}
                data-parameter={parameter.name}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2"
              >
                <span className="text-fg text-small font-mono font-semibold">
                  {parameter.name}
                </span>
                <span className="text-fg-muted text-small">
                  <TypeText
                    type={parameter.type}
                    pageKey={parameter.typePageKey}
                    base={base}
                  />
                </span>
                <span className="text-fg-muted text-small">
                  {parameter.required ? 'Required' : 'Optional'}
                  {parameter.default ? `, default ${parameter.default}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-fg-muted text-small mt-2">No parameters.</p>
        )}
      </Section>
      <Section id="sdk-returns" title="Returns">
        {contract.returns.type ? (
          <div className="mt-2 flex flex-col gap-1">
            <p className="text-small">
              <TypeText
                type={contract.returns.type}
                pageKey={contract.returns.typePageKey}
                base={base}
              />
            </p>
            {contract.returns.delivery ? (
              <p
                className="text-fg-muted text-small"
                data-testid="docs-sdk-delivery"
              >
                {SDK_DELIVERY_TEXT[contract.returns.delivery]}
              </p>
            ) : null}
          </div>
        ) : (
          <Gap />
        )}
      </Section>
      <Section id="sdk-errors" title="Errors">
        {contract.raises.length ? (
          <ul className="mt-2 flex flex-col gap-1">
            {contract.raises.map((error) => (
              <li key={error.code} className="text-small">
                <Link
                  href={errorReferenceHref(base, error.code)}
                  className="font-mono hover:underline"
                >
                  {error.code}
                </Link>
                {error.status ? (
                  <span className="text-fg-muted"> · {error.status}</span>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <Gap />
        )}
      </Section>
      <Section id="sdk-endpoint" title="Endpoint">
        {contract.endpoint ? (
          <p
            className="text-small mt-2 font-mono"
            data-testid="docs-sdk-endpoint"
          >
            {contract.endpoint.pageKey ? (
              <Link
                href={docsKeyHref(base, contract.endpoint.pageKey)}
                className="hover:underline"
              >
                {contract.endpoint.method} {contract.endpoint.path}
              </Link>
            ) : (
              `${contract.endpoint.method ?? ''} ${contract.endpoint.path ?? ''}`.trim()
            )}
          </p>
        ) : (
          <p className="text-fg-muted text-small mt-2">
            This method calls no HTTP endpoint that discovery found.
          </p>
        )}
      </Section>
    </div>
  )
}

/**
 * A type page (D05): the kind of type, its properties with optionality and
 * nullability, and enum values or union variants with the discriminator.
 */
export function DocsSdkType({
  contract,
  base,
}: {
  contract: DocsSdkTypeContract
  base: string
}) {
  return (
    <div data-testid="docs-sdk-type">
      {contract.typeKind ? (
        <p className="text-fg-muted text-small mt-2">
          {contract.typeKind === 'type' ? 'Type alias' : contract.typeKind}
        </p>
      ) : null}
      {contract.properties.length ? (
        <Section id="type-properties" title="Properties">
          <ul className="divide-line border-line mt-3 divide-y rounded-md border">
            {contract.properties.map((property) => (
              <li
                key={property.name}
                data-property={property.name}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2"
              >
                <span className="text-fg text-small font-mono font-semibold">
                  {property.name}
                </span>
                <span className="text-fg-muted text-small">
                  <TypeText
                    type={property.type}
                    pageKey={property.typePageKey}
                    base={base}
                  />
                </span>
                <span className="text-fg-muted text-small">
                  {property.required ? 'Required' : 'Optional'}
                  {property.nullable ? ', nullable' : ''}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {contract.members.length ? (
        <Section
          id="type-members"
          title={contract.typeKind === 'enum' ? 'Values' : 'Variants'}
        >
          {contract.discriminator ? (
            <p
              className="text-small mt-2"
              data-testid="docs-type-discriminator"
            >
              Variants are told apart by{' '}
              <code className="font-mono">{contract.discriminator}</code>.
            </p>
          ) : null}
          <ul className="mt-2 flex flex-col gap-1">
            {contract.members.map((member) => (
              <li key={member.value} className="text-small">
                <TypeText
                  type={member.value}
                  pageKey={member.typePageKey}
                  base={base}
                />
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {!contract.properties.length && !contract.members.length ? <Gap /> : null}
    </div>
  )
}

/** Endpoints with no SDK method (D05), on the SDK reference landing. */
export function DocsSdkUncovered({
  endpoints,
  base,
}: {
  endpoints: NonNullable<DocsPublicationDetail['uncoveredEndpoints']>
  base: string
}) {
  if (endpoints.length === 0) return null
  return (
    <section
      aria-labelledby="sdk-uncovered"
      className="mt-6 max-w-[76ch]"
      data-testid="docs-sdk-uncovered"
    >
      <h2 id="sdk-uncovered" className="text-fg text-body font-semibold">
        No SDK method
      </h2>
      <p className="text-fg-muted text-small mt-1">
        These endpoints have no SDK method and no recorded reason for leaving
        one out.
      </p>
      <ul className="mt-2 flex flex-col gap-1">
        {endpoints.map((endpoint) => {
          const label =
            `${endpoint.method ?? ''} ${endpoint.path ?? endpoint.entityKey}`.trim()
          return (
            <li key={endpoint.entityKey} className="text-small font-mono">
              {endpoint.pageKey ? (
                <Link
                  href={docsKeyHref(base, endpoint.pageKey)}
                  className="hover:underline"
                >
                  {label}
                </Link>
              ) : (
                label
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
