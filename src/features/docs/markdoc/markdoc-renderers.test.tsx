/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { join } from 'node:path'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSection } from '@876/projects/contracts'

import { DOCS_CODE_LANGUAGE_STORAGE_KEY } from '../components/docs-code-panel.js'
import { DocsDetail, docsPagePanelExamples } from '../components/docs-data.js'
import { DocsLayerProvider } from '../components/docs-layer-context.js'
import { DocsSectionBody } from '../components/docs-section-body.js'
import { Attribute, EnumValue } from './components/attribute-tags.js'
import {
  MarkdocContent,
  extractMarkdocAsideExamples,
  isAllowedMarkdocHref,
  isAllowedMarkdocImageSrc,
  renderMarkdocNode,
} from './index.js'

vi.mock('../components/docs-page-actions.js', () => ({
  DocsPageActions: () => null,
}))

const docsBase = '/projects/prj_1/docs'

function resetBrowser() {
  window.localStorage.clear()
  window.history.replaceState(null, '', '/projects/prj_1/docs/api/customers')
}

beforeEach(() => {
  resetBrowser()
})

afterEach(() => {
  cleanup()
  resetBrowser()
  vi.restoreAllMocks()
})

function makeSection(
  title: string,
  bodyMarkdown: string,
  over: Partial<DocsSection> = {}
): DocsSection {
  const key = title.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return {
    object: 'projects.docs-section',
    id: `sec_${key}`,
    tenantId: 't',
    projectId: 'prj_1',
    pageId: 'pg_1',
    key,
    title,
    order: 0,
    owner: 'authored',
    bodyMarkdown,
    sourceFingerprint: null,
    verifiedRevision: null,
    verifiedAt: null,
    visibility: 'internal',
    version: 1,
    createdAt: 1,
    updatedAt: 1,
    ...over,
  }
}

function makeDetail(
  sections: DocsSection[],
  page: Record<string, unknown> = {}
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: {
      awaiting: false,
      since: null,
      approvedBy: null,
      approvedAt: null,
    },
    page: {
      object: 'projects.docs-page',
      id: 'pg_1',
      tenantId: 't',
      projectId: 'prj_1',
      key: 'api/customers/create',
      title: 'Create a customer',
      summary: 'Creates a customer profile.',
      entityId: null,
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      parentPageId: null,
      navigationOrder: null,
      publishedRevisionId: 'rev_1',
      structureVersion: 1,
      createdAt: 1,
      updatedAt: 1_700_000_000,
      ...page,
    },
    sections,
    parents: [],
  } as unknown as DocsPageDetail
}

describe('Markdoc per-tag renderers (§4.2 — all 28 tags)', () => {
  it('3 & 4. renders {% attribute %} (nested, secondary, location grouping, pills) and {% enum-value %}', () => {
    const md = `
{% attribute name="email" type="string" required=true pii=true in="body" %}
Customer email address.
{% /attribute %}
{% attribute name="tax" type="object" nullable=true expandable=true in="body" %}
Tax configuration applied to finalized invoices.
  {% attribute name="validate_location" type="enum" required=true %}
  Validation timing for customer tax addresses.
    {% enum-value value="immediately" default=true %}Rejects invalid addresses on save.{% /enum-value %}
    {% enum-value value="deferred" %}Validates before first invoice finalization.{% /enum-value %}
  {% /attribute %}
{% /attribute %}
{% attribute name="balance" type="integer" secondary=true default=0 %}
Current balance in cents.
{% /attribute %}
`
    render(<MarkdocContent markdown={md} />)
    expect(screen.getByText('email')).toBeInTheDocument()
    expect(screen.getByText('Required')).toBeInTheDocument()
    expect(screen.getByText('PII')).toBeInTheDocument()
    expect(screen.getByText('Nullable')).toBeInTheDocument()
    expect(screen.getByText('Expandable')).toBeInTheDocument()

    // Child attributes are collapsed initially, then expand via Show child parameters / Expand all
    expect(screen.queryByText('validate_location')).toBeNull()
    const subBtn = screen.getByTestId('subfields-btn')
    expect(subBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(subBtn)
    expect(subBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('validate_location')).toBeInTheDocument()
    expect(screen.getByText('immediately')).toBeInTheDocument()
    expect(
      screen.getByText('Rejects invalid addresses on save.')
    ).toBeInTheDocument()
    expect(screen.getByText('deferred')).toBeInTheDocument()

    // Expand all / Collapse all toggles nested attributes
    const toggleAll = screen.getByTestId('toggle-all')
    fireEvent.click(toggleAll)
    expect(screen.getByText('validate_location')).toBeInTheDocument()
    fireEvent.click(toggleAll)
    expect(screen.queryByText('validate_location')).toBeNull()

    // Secondary attributes fold behind More parameters
    expect(screen.queryByText('balance')).toBeNull()
    const moreBtn = screen.getByTestId('more-attributes-btn')
    expect(moreBtn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(moreBtn)
    expect(moreBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('balance')).toBeInTheDocument()

    // Multi-location grouping (Path / Query / Body)
    cleanup()
    const multiLoc = `
{% attribute name="id" type="string" required=true in="path" %}Customer id.{% /attribute %}
{% attribute name="expand" type="string[]" in="query" %}Fields to expand.{% /attribute %}
{% attribute name="email" type="string" in="body" %}Customer email.{% /attribute %}
`
    render(<MarkdocContent markdown={multiLoc} />)
    expect(screen.getByText('Path parameters')).toBeInTheDocument()
    expect(screen.getByText('Query parameters')).toBeInTheDocument()
    expect(screen.getByText('Body parameters')).toBeInTheDocument()
  })

  it('D3: lifts inline {% enum-value %} out of <p> and renders enum items inside a <ul> without invalid HTML', () => {
    const inlineEnumMd = `
{% attribute name="kind" type="enum" required=true in="body" %}
Plan commercial model.
  {% enum-value value="consumer" default=true %}Individual consumer subscription tier.{% /enum-value %}
  {% enum-value value="api" %}Pay-as-you-go API billing.{% /enum-value %}
{% /attribute %}
`
    const { container } = render(<MarkdocContent markdown={inlineEnumMd} />)
    expect(
      container.querySelector('p [data-markdoc-tag="enum-value"]')
    ).toBeNull()
    expect(container.querySelector('p li')).toBeNull()
    expect(container.querySelector('p div')).toBeNull()

    const enumItems = [
      ...container.querySelectorAll('[data-markdoc-tag="enum-value"]'),
    ]
    expect(enumItems).toHaveLength(2)
    for (const item of enumItems) {
      expect(item.tagName).toBe('LI')
      expect(item.parentElement?.tagName).toBe('UL')
    }
    expect(screen.getByText('Plan commercial model.')).toBeInTheDocument()
    expect(screen.getByText('Possible enum values')).toBeInTheDocument()

    // Direct React <Attribute> render bypassing sanitize.ts also flattens <p> children into <ul>.
    cleanup()
    const direct = render(
      <Attribute name="status" type="enum">
        <p>
          Lifecycle state.{' '}
          <EnumValue value="active" default>
            Active plan.
          </EnumValue>
          <EnumValue value="retired">Retired plan.</EnumValue>
        </p>
      </Attribute>
    )
    expect(
      direct.container.querySelector('p [data-markdoc-tag="enum-value"]')
    ).toBeNull()
    expect(direct.container.querySelector('p li')).toBeNull()
    expect(direct.container.querySelector('p div')).toBeNull()
    const directEnums = [
      ...direct.container.querySelectorAll('[data-markdoc-tag="enum-value"]'),
    ]
    expect(directEnums).toHaveLength(2)
    for (const item of directEnums) {
      expect(item.parentElement?.tagName).toBe('UL')
    }
    expect(direct.container.querySelector('p')?.textContent?.trim()).toBe(
      'Lifecycle state.'
    )

    // Server render emits valid HTML with <ul><li data-markdoc-tag="enum-value">...</li></ul> outside <p>.
    const ssrHtml = renderToStaticMarkup(
      <MarkdocContent markdown={inlineEnumMd} />
    )
    expect(ssrHtml).toMatch(/<ul[^>]*><li[^>]*data-markdoc-tag="enum-value"/)
    expect(ssrHtml).not.toMatch(/<p[^>]*>[\s\S]*?<li\b[\s\S]*?<\/p>/)
  })

  it('5. renders {% returns %} open for 2xx and collapsed for 4xx/5xx', () => {
    const md = `
{% returns status=200 type="List<Customer>" %}
Returns a paginated cursor list.
{% attribute name="has_more" type="boolean" %}
True when additional customers exist.
{% /attribute %}
{% /returns %}

{% returns status=404 type="ApiError" %}
Returned when the customer does not exist.
{% /returns %}
`
    const { container } = render(<MarkdocContent markdown={md} />)
    const okBlock = container.querySelector(
      '[data-markdoc-tag="returns"][data-status="200"]'
    )!
    expect(okBlock.tagName).toBe('SECTION')
    expect(screen.getByText('List<Customer>')).toBeInTheDocument()
    expect(screen.getByText('has_more')).toBeInTheDocument()

    const errBlock = container.querySelector(
      '[data-markdoc-tag="returns"][data-status="404"]'
    )!
    expect(errBlock.tagName).toBe('DETAILS')
    expect(errBlock).not.toHaveAttribute('open')
  })

  it('6 & 7. renders {% errors %} (searchable + domain filter) and {% error %} with stable #code anchor and renamedTo link', () => {
    const md = `
{% errors title="Billing errors" searchable=true %}
{% error code="customer/email_in_use" status=409 retryable=false domain="customers" %}
Another customer already uses that email address.
{% /error %}
{% error code="rate_limit/exceeded" status=429 retryable=true domain="platform" state="renamed" renamedTo="platform/rate_limited" %}
Too many requests hit the endpoint.
{% /error %}
{% /errors %}
`
    const { container } = render(<MarkdocContent markdown={md} />)
    expect(screen.getByText('Billing errors')).toBeInTheDocument()
    const errEl = container.querySelector(
      '[data-error-code="customer/email_in_use"]'
    )!
    expect(errEl).toHaveAttribute('id', 'customer/email_in_use')
    expect(screen.getByText('409')).toBeInTheDocument()
    expect(screen.getByText('Not retryable')).toBeInTheDocument()
    expect(screen.getByText('Retryable')).toBeInTheDocument()
    expect(
      screen.getByRole('link', { name: 'platform/rate_limited' })
    ).toHaveAttribute('href', '#platform%2Frate_limited')

    const input = screen.getByRole('searchbox', { name: 'Filter error codes' })
    fireEvent.change(input, { target: { value: 'rate_limit' } })
    expect(screen.queryByText('customer/email_in_use')).toBeNull()
    expect(screen.getByText('rate_limit/exceeded')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: 'customers' }))
    expect(screen.getByText('customer/email_in_use')).toBeInTheDocument()
    expect(screen.queryByText('rate_limit/exceeded')).toBeNull()
  })

  it('8 & 9. renders {% code-tabs %} and {% code %} with language sync, ?lang= replaceState, and panel="aside" handling', () => {
    const md = [
      '{% code-tabs title="Create a customer" syncKey="codeLanguage" %}',
      '{% code language="curl" title="cURL" kind="request" panel="aside" %}',
      '```bash',
      'curl -X POST https://api.example.com/v1/customers',
      '```',
      '{% /code %}',
      '{% code language="ts" title="Node SDK" kind="request" panel="aside" variant="local-development" %}',
      '```ts',
      "const customer = await client.customers.create({ email: 'ada@example.com' })",
      '```',
      '{% /code %}',
      '{% /code-tabs %}',
    ].join('\n')

    const { container } = render(<MarkdocContent markdown={md} hasAsidePanel />)
    const tabsSection = container.querySelector(
      '[data-markdoc-tag="code-tabs"]'
    )!
    expect(tabsSection.className).toContain('xl:hidden')

    const curlTab = screen.getByRole('tab', { name: 'cURL' })
    const nodeTab = screen.getByRole('tab', { name: 'Node SDK' })
    expect(curlTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText(
        /curl -X POST https:\/\/api\.example\.com\/v1\/customers/
      )
    ).toBeInTheDocument()

    fireEvent.click(nodeTab)
    expect(nodeTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/client\.customers\.create/)).toBeInTheDocument()
    expect(window.localStorage.getItem(DOCS_CODE_LANGUAGE_STORAGE_KEY)).toBe(
      'ts'
    )
    expect(window.location.search).toContain('lang=ts')

    const extracted = extractMarkdocAsideExamples(md)
    expect(extracted).toHaveLength(2)
    expect(extracted[0]!.language).toBe('curl')
    expect(extracted[1]!.language).toBe('ts')

    // Standalone {% code %} inline
    cleanup()
    const inlineCode = [
      '{% code language="json" title="Sample response" kind="response" variant="legacy" %}',
      '```json',
      '{"id":"cus_1"}',
      '```',
      '{% /code %}',
    ].join('\n')
    render(<MarkdocContent markdown={inlineCode} />)
    expect(screen.getByText('Sample response')).toBeInTheDocument()
    expect(screen.getByText('Legacy')).toBeInTheDocument()
    expect(screen.getByText('{"id":"cus_1"}')).toBeInTheDocument()
  })

  it('11 & 12. renders {% steps %} and {% step %} with numbering, scope badges, destructive badge, and collapsible toggle', () => {
    const md = `
{% steps variant="collapsible" %}
{% step title="Create an invoice draft" scope="server" expanded=true %}
Call the invoice creation endpoint on your server.
{% /step %}
{% step title="Delete draft invoice" scope="operator" expanded=false destructive=true %}
Permanently removes the unsent draft.
{% /step %}
{% /steps %}
`
    render(<MarkdocContent markdown={md} />)
    expect(screen.getByText('Server-side')).toBeInTheDocument()
    expect(screen.getByText('Operator')).toBeInTheDocument()
    expect(screen.getByText('Destructive')).toBeInTheDocument()
    expect(
      screen.getByText('Call the invoice creation endpoint on your server.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Permanently removes the unsent draft.')
    ).toBeNull()

    const step2Btn = screen.getByRole('button', {
      name: /Delete draft invoice/,
    })
    expect(step2Btn).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(step2Btn)
    expect(step2Btn).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByText('Permanently removes the unsent draft.')
    ).toBeInTheDocument()
  })

  it('13 & 14. renders {% tabs %} and {% tab %} with synced syncKey and accessible keyboard switching', () => {
    const md = `
{% tabs syncKey="surface" defaultTab="With the API" %}
{% tab label="In 876 Invoice" %}
Open Settings and switch on reminders.
{% /tab %}
{% tab label="With the API" %}
Send PATCH /v1/settings/reminders.
{% /tab %}
{% /tabs %}
`
    render(<MarkdocContent markdown={md} />)
    const appTab = screen.getByRole('tab', { name: 'In 876 Invoice' })
    const apiTab = screen.getByRole('tab', { name: 'With the API' })
    expect(apiTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Send PATCH /v1/settings/reminders.')
    ).toBeInTheDocument()
    expect(
      screen.queryByText('Open Settings and switch on reminders.')
    ).toBeNull()

    fireEvent.keyDown(apiTab, { key: 'ArrowLeft' })
    expect(appTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText('Open Settings and switch on reminders.')
    ).toBeInTheDocument()
    expect(window.localStorage.getItem('docs.tabs.surface')).toBe(
      'In 876 Invoice'
    )
  })

  it('20. renders {% rule %} with name and regions while NEVER exposing status in the reader DOM', () => {
    const md = `
{% rule id="late-fee-grace" name="Overdue reminder cadence" status="observed" regions=["JM", "US"] %}
When an open invoice remains unpaid 3 days after its due date, the system sends up to three reminders.
{% /rule %}
`
    const { container } = render(<MarkdocContent markdown={md} />)
    expect(screen.getByText('Overdue reminder cadence')).toBeInTheDocument()
    expect(screen.getByText('JM')).toBeInTheDocument()
    expect(screen.getByText('US')).toBeInTheDocument()
    expect(container.textContent).not.toMatch(
      /\bobserved\b|\bspecified\b|\bundefined\b/i
    )
  })

  it('21. renders {% source /%} collapsed in Using it mode and open in How it is built mode', () => {
    const md = `{% source path="apps/api/src/modules/invoices/reminders.service.ts" symbol="evaluateOverdueInvoices" line=42 role="enforcer" /%}`
    const { container, rerender } = render(
      <DocsLayerProvider initialMode="using">
        <MarkdocContent markdown={md} />
      </DocsLayerProvider>
    )
    const details = container.querySelector(
      'details[data-markdoc-tag="source"]'
    )!
    expect(details).not.toHaveAttribute('open')
    expect(
      screen.getByText(
        'apps/api/src/modules/invoices/reminders.service.ts#evaluateOverdueInvoices:42'
      )
    ).toBeInTheDocument()
    expect(screen.getByText('Enforcer')).toBeInTheDocument()

    rerender(
      <DocsLayerProvider initialMode="built">
        <MarkdocContent markdown={md} />
      </DocsLayerProvider>
    )
    expect(
      container.querySelector('details[data-markdoc-tag="source"]')
    ).toHaveAttribute('open')
  })

  it('22. renders {% decision %} using DecisionChip, collapsed in Using it mode, open in How it is built mode, and inline inside UnderTheHood/Internals (F04)', () => {
    const md = `{% decision id="D04" plan="ecosystem-docs-engine" status="accepted" summary="Four documentation layers per project" /%}`
    const { container, rerender } = render(
      <DocsLayerProvider initialMode="using">
        <MarkdocContent markdown={md} projectId="prj_1" pageLayer="guides" />
      </DocsLayerProvider>
    )
    const details = container.querySelector(
      'details[data-markdoc-tag="decision"]'
    )!
    expect(details).toBeInTheDocument()
    expect(details).not.toHaveAttribute('open')
    const chip = screen.getByRole('button', { name: 'Decision D04' })
    expect(chip).toBeInTheDocument()
    expect(screen.getByText('Accepted')).toBeInTheDocument()
    expect(
      screen.getByText(/Four documentation layers per project/)
    ).toBeInTheDocument()

    rerender(
      <DocsLayerProvider initialMode="built">
        <MarkdocContent markdown={md} projectId="prj_1" pageLayer="guides" />
      </DocsLayerProvider>
    )
    expect(
      container.querySelector('details[data-markdoc-tag="decision"]')
    ).toHaveAttribute('open')

    // On an Internals page, renders inline without wrapping in <details>
    rerender(
      <DocsLayerProvider initialMode="using">
        <MarkdocContent markdown={md} projectId="prj_1" pageLayer="internals" />
      </DocsLayerProvider>
    )
    expect(
      container.querySelector('details[data-markdoc-tag="decision"]')
    ).toBeNull()
    expect(
      container.querySelector('span[data-markdoc-tag="decision"]')
    ).toBeInTheDocument()

    // Inside UnderTheHood, also renders inline without a nested <details>
    const insideUnderTheHood = [
      '{% under-the-hood title="Under the hood" %}',
      md,
      '{% /under-the-hood %}',
    ].join('\n')
    rerender(
      <DocsLayerProvider initialMode="using">
        <MarkdocContent
          markdown={insideUnderTheHood}
          projectId="prj_1"
          pageLayer="guides"
        />
      </DocsLayerProvider>
    )
    expect(
      container.querySelector('details[data-markdoc-tag="decision"]')
    ).toBeNull()
    expect(
      container.querySelector('span[data-markdoc-tag="decision"]')
    ).toBeInTheDocument()
  })

  it('25. renders {% under-the-hood %} collapsed in Using it mode, open in How it is built mode, with links to underlying API/service operations', () => {
    const md = `
{% under-the-hood title="Under the hood" targetEntity="endpoint:apps/api/create-invoice" layer="internals" %}
Calls [POST /v1/invoices](/projects/prj_1/docs/api/invoices/create) and acquires a PostgreSQL sequence lock.

{% source path="apps/api/src/modules/invoices/invoices.repository.ts" symbol="allocateNumber" /%}
{% /under-the-hood %}
`
    const { container, rerender } = render(
      <DocsLayerProvider initialMode="using">
        <MarkdocContent
          markdown={md}
          docsBase={docsBase}
          references={{
            'endpoint:apps/api/create-invoice': {
              title: 'Create an invoice (API operation)',
              pageKey: 'api/invoices/create',
            },
          }}
        />
      </DocsLayerProvider>
    )
    const linkBar = screen.getByTestId('under-the-hood-links')
    const targetLink = within(linkBar).getByRole('link', {
      name: 'Create an invoice (API operation)',
    })
    expect(targetLink).toHaveAttribute(
      'href',
      `${docsBase}/api/invoices/create?view=built`
    )
    expect(
      screen.getByRole('link', { name: 'POST /v1/invoices' })
    ).toHaveAttribute('href', '/projects/prj_1/docs/api/invoices/create')

    const details = container.querySelector(
      '[data-markdoc-tag="under-the-hood"] details'
    )!
    expect(details).not.toHaveAttribute('open')
    // Source inside UnderTheHood renders inline without a nested <details>
    expect(
      details.querySelector('details[data-markdoc-tag="source"]')
    ).toBeNull()
    expect(
      details.querySelector('[data-markdoc-tag="source"]')
    ).toBeInTheDocument()

    rerender(
      <DocsLayerProvider initialMode="built">
        <MarkdocContent
          markdown={md}
          docsBase={docsBase}
          references={{
            'endpoint:apps/api/create-invoice': {
              title: 'Create an invoice (API operation)',
              pageKey: 'api/invoices/create',
            },
          }}
        />
      </DocsLayerProvider>
    )
    expect(
      container.querySelector('[data-markdoc-tag="under-the-hood"] details')
    ).toHaveAttribute('open')
  })

  it('27. renders {% visibility %} for humans/all, hides agents always, and gates maintainers on canMaintain', () => {
    const md = `
{% visibility for="humans" %}
Visible to human readers.
{% /visibility %}

{% visibility for="agents" %}
AGENT_ONLY_DIRECTIVE_SECRET
{% /visibility %}

{% visibility for="maintainers" %}
MAINTAINER_ONLY_NOTE
{% /visibility %}
`
    const { rerender } = render(
      <MarkdocContent markdown={md} canMaintain={false} />
    )
    expect(screen.getByText('Visible to human readers.')).toBeInTheDocument()
    expect(screen.queryByText(/AGENT_ONLY_DIRECTIVE_SECRET/)).toBeNull()
    expect(screen.queryByText(/MAINTAINER_ONLY_NOTE/)).toBeNull()

    rerender(<MarkdocContent markdown={md} canMaintain />)
    expect(screen.getByText('Visible to human readers.')).toBeInTheDocument()
    expect(screen.queryByText(/AGENT_ONLY_DIRECTIVE_SECRET/)).toBeNull()
    expect(screen.getByText('MAINTAINER_ONLY_NOTE')).toBeInTheDocument()
  })
})

describe('Markdoc security & forbidden content (never reaches the DOM)', () => {
  it('enforces allowed URL schemes on links and images matching the SDK validator', () => {
    expect(isAllowedMarkdocHref('https://example.com')).toBe(true)
    expect(isAllowedMarkdocHref('http://localhost:3008/docs')).toBe(true)
    expect(isAllowedMarkdocHref('mailto:support@example.com')).toBe(true)
    expect(isAllowedMarkdocHref('/projects/p1/docs/api')).toBe(true)
    expect(isAllowedMarkdocHref('#parameters')).toBe(true)
    expect(isAllowedMarkdocHref('./create')).toBe(true)

    expect(isAllowedMarkdocHref('javascript:alert(1)')).toBe(false)
    expect(isAllowedMarkdocHref('JaVa%09ScRiPt:alert(1)')).toBe(false)
    expect(
      isAllowedMarkdocHref('data:text/html,<script>alert(1)</script>')
    ).toBe(false)
    expect(isAllowedMarkdocHref('vbscript:msgbox(1)')).toBe(false)
    expect(isAllowedMarkdocHref('file:///etc/passwd')).toBe(false)
    expect(isAllowedMarkdocHref('//evil.example/x')).toBe(false)

    expect(isAllowedMarkdocImageSrc('https://cdn.example.com/a.png')).toBe(true)
    expect(isAllowedMarkdocImageSrc('/images/diagram.png')).toBe(true)
    expect(isAllowedMarkdocImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe(
      false
    )
    expect(isAllowedMarkdocImageSrc('javascript:alert(1)')).toBe(false)
    expect(isAllowedMarkdocImageSrc('mailto:a@b.com')).toBe(false)
  })

  it('strips raw HTML, forbidden links/images, disabled/unknown tags, variables/functions, forbidden attributes, path traversal, and secret defaults', () => {
    const malicious = [
      'Safe intro with [good link](https://example.com/ok) and [mail](mailto:hi@example.com) and ![ok](/img/ok.png).',
      '',
      '<script>window.__xss = "PWNED"</script>',
      '<iframe src="https://evil.example">IFRAME_BODY</iframe>',
      '<img src=x onerror="alert(1)">',
      '<div onclick="evil()">RAW_DIV</div>',
      '',
      '[bad js](javascript:alert(1)) and [bad data](data:text/html,BAD_DATA) and [bad vbs](vbscript:msgbox(1))',
      '![bad img](data:image/png;base64,AAAA) ![bad js img](javascript:alert(1))',
      '',
      '{% if true %}DISABLED_IF_SECRET{% /if %}',
      '{% partial file="secret.md" /%}',
      '{% custom-evil %}UNKNOWN_TAG_SECRET{% /custom-evil %}',
      '',
      '{% callout type="note" style="color:red" onclick="evil()" %}',
      'Allowed callout body without forbidden attributes.',
      '{% /callout %}',
      '',
      'Variable leak check: {% $secretToken %}',
      '{% source path="../etc/passwd" /%}',
      '{% source path="/etc/shadow" /%}',
      '{% attribute name="api_key" type="string" secret=true default="sk_live_REAL_SECRET_999" %}',
      'API secret key.',
      '{% /attribute %}',
    ].join('\n')

    const { container } = render(<MarkdocContent markdown={malicious} />)

    // Allowed content remains
    expect(screen.getByRole('link', { name: 'good link' })).toHaveAttribute(
      'href',
      'https://example.com/ok'
    )
    expect(screen.getByRole('link', { name: 'mail' })).toHaveAttribute(
      'href',
      'mailto:hi@example.com'
    )
    const imgs = container.querySelectorAll('img')
    expect(imgs).toHaveLength(1)
    expect(imgs[0]).toHaveAttribute('src', '/img/ok.png')
    expect(
      screen.getByText('Allowed callout body without forbidden attributes.')
    ).toBeInTheDocument()

    // Forbidden DOM nodes never exist
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('iframe')).toBeNull()
    expect(container.querySelector('[onclick]')).toBeNull()
    expect(container.querySelector('[onerror]')).toBeNull()
    expect(container.querySelector('[style]')).toBeNull()
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull()
    expect(container.querySelector('a[href^="data:"]')).toBeNull()
    expect(container.querySelector('a[href^="vbscript:"]')).toBeNull()
    expect(container.querySelector('img[src^="data:"]')).toBeNull()

    // Forbidden payloads never reach DOM text/HTML
    expect(container.innerHTML).not.toContain('PWNED')
    expect(container.innerHTML).not.toContain('IFRAME_BODY')
    expect(container.innerHTML).not.toContain('javascript:')
    expect(container.innerHTML).not.toContain('data:image/png')
    expect(container.innerHTML).not.toContain('vbscript:')
    expect(container.innerHTML).not.toContain('DISABLED_IF_SECRET')
    expect(container.innerHTML).not.toContain('UNKNOWN_TAG_SECRET')
    expect(container.innerHTML).not.toContain('../etc/passwd')
    expect(container.innerHTML).not.toContain('/etc/shadow')
    expect(container.innerHTML).not.toContain('sk_live_REAL_SECRET_999')
    expect(screen.getByText('<SECRET_VALUE>')).toBeInTheDocument()
  })

  it('blocks disallowed raw HTML tags and dangerous props even on direct renderMarkdocNode calls', () => {
    const maliciousTree = {
      $$mdtype: 'Tag' as const,
      name: 'article',
      attributes: {},
      children: [
        {
          $$mdtype: 'Tag' as const,
          name: 'script',
          attributes: {},
          children: ['alert("xss")'],
        },
        {
          $$mdtype: 'Tag' as const,
          name: 'p',
          attributes: {
            style: 'color:red',
            onClick: 'evil()',
            dangerouslySetInnerHTML: { __html: '<b>injected</b>' },
          },
          children: ['Safe paragraph'],
        },
      ],
    }

    const { container } = render(<>{renderMarkdocNode(maliciousTree)}</>)
    expect(container.querySelector('script')).toBeNull()
    expect(container.querySelector('b')).toBeNull()
    const p = container.querySelector('p')!
    expect(p).toHaveTextContent('Safe paragraph')
    expect(p).not.toHaveAttribute('style')
    expect(p).not.toHaveAttribute('onclick')
  })

  it('drops nested {% attribute %} beyond max depth 8 and orphan child tags outside their required parent', () => {
    // 9 levels deep: level 9 must be dropped
    let deep = ''
    for (let i = 1; i <= 9; i += 1) {
      deep += `${'  '.repeat(i - 1)}{% attribute name="lvl_${i}" type="object" %}\n`
    }
    deep += `${'  '.repeat(9)}DEEP_LEVEL_9_TEXT\n`
    for (let i = 9; i >= 1; i -= 1) {
      deep += `${'  '.repeat(i - 1)}{% /attribute %}\n`
    }
    const orphan = [
      deep,
      '{% enum-value value="orphan_enum" %}ORPHAN_ENUM_TEXT{% /enum-value %}',
      '{% error code="orphan/err" %}ORPHAN_ERR_TEXT{% /error %}',
      '{% step title="Orphan step" %}ORPHAN_STEP_TEXT{% /step %}',
    ].join('\n')

    const { container } = render(<MarkdocContent markdown={orphan} />)
    expect(screen.getByText('lvl_1')).toBeInTheDocument()
    expect(container.innerHTML).not.toContain('lvl_9')
    expect(container.innerHTML).not.toContain('DEEP_LEVEL_9_TEXT')
    expect(container.innerHTML).not.toContain('ORPHAN_ENUM_TEXT')
    expect(container.innerHTML).not.toContain('ORPHAN_ERR_TEXT')
    expect(container.innerHTML).not.toContain('ORPHAN_STEP_TEXT')
  })

  it('keeps relative Markdoc links relative in built mode and distinguishes internal next/link from external/mailto anchors (F01, F06)', () => {
    const md = [
      'Read [relative guide](../a?lang=ts#h), [query link](?x=1), [internal page](/projects/prj_1/docs/guides/start), [external](https://example.com/docs), and [support](mailto:support@example.com).',
    ].join('\n')

    render(
      <DocsLayerProvider initialMode="built">
        <MarkdocContent markdown={md} docsBase={docsBase} />
      </DocsLayerProvider>
    )

    const relative = screen.getByRole('link', { name: 'relative guide' })
    expect(relative).toHaveAttribute('href', '../a?lang=ts&view=built#h')
    expect(relative).not.toHaveAttribute('rel')

    const queryOnly = screen.getByRole('link', { name: 'query link' })
    expect(queryOnly).toHaveAttribute('href', '?x=1&view=built')
    expect(queryOnly).not.toHaveAttribute('rel')

    const internal = screen.getByRole('link', { name: 'internal page' })
    expect(internal).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/guides/start?view=built'
    )
    expect(internal).not.toHaveAttribute('rel')

    const external = screen.getByRole('link', { name: 'external' })
    expect(external).toHaveAttribute('href', 'https://example.com/docs')
    expect(external).toHaveAttribute('rel', 'noopener noreferrer')

    const mailto = screen.getByRole('link', { name: 'support' })
    expect(mailto).toHaveAttribute('href', 'mailto:support@example.com')
    expect(mailto).not.toHaveAttribute('rel')
  })
})

describe('Page view integration (DocsSectionBody, DocsDetail, and legacy non-Markdoc pages)', () => {
  it('renders Markdoc sections inside DocsDetail without misclassifying {% source %} or {% under-the-hood %} as code-level prose', () => {
    const md = `
{% endpoint method="POST" path="/v1/invoices" auth="API key" %}
Creates a draft invoice.

{% attribute name="customer_id" type="string" required=true in="body" %}
Owning customer id.
{% /attribute %}

{% code-tabs %}
{% code language="curl" title="cURL" kind="request" panel="aside" %}
\`\`\`bash
curl -X POST https://api.example.com/v1/invoices
\`\`\`
{% /code %}
{% /code-tabs %}

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/invoices" %}
Allocates sequential invoice numbers.
{% source path="apps/api/src/modules/invoices/invoices.repository.ts" symbol="allocateNumber" /%}
{% /under-the-hood %}
{% /endpoint %}
`
    const detail = makeDetail([makeSection('Create invoice', md)], {
      unitKind: 'endpoint',
      unitKey: 'endpoint:apps/api/create-invoice',
    })

    const { container } = render(<DocsDetail detail={detail} />)
    // Stays in the main reader flow, not yanked out into DocsHowItsBuilt
    expect(screen.queryByTestId('docs-how-its-built')).toBeNull()
    expect(container.querySelectorAll('article')).toHaveLength(1)
    const endpoint = container.querySelector(
      '[data-markdoc-tag="endpoint"]'
    ) as HTMLElement
    expect(endpoint).toBeInTheDocument()
    expect(within(endpoint).getByText('/v1/invoices')).toBeInTheDocument()
    expect(within(endpoint).getByText('customer_id')).toBeInTheDocument()
    expect(
      screen.getByTestId('under-the-hood-links').querySelector('a')
    ).toHaveAttribute(
      'href',
      '/projects/prj_1/docs/module/apps/api/invoices?view=built'
    )

    // Extracts panel="aside" code snippets into docsPagePanelExamples
    const panelExamples = docsPagePanelExamples(detail, null)
    expect(panelExamples).toHaveLength(1)
    expect(panelExamples[0]!.language).toBe('curl')
    expect(panelExamples[0]!.method).toBe('POST')
    expect(panelExamples[0]!.path).toBe('/v1/invoices')
  })

  it('keeps existing non-Markdoc Markdown and ```exhibit fences working unchanged', () => {
    const legacy = [
      'Plain **Markdown** paragraph with [a link](https://example.com).',
      '',
      '```exhibit nope',
      '{}',
      '```',
    ].join('\n')
    const { container } = render(<DocsSectionBody markdown={legacy} />)
    expect(container.querySelector('[data-markdoc-root]')).toBeNull()
    expect(screen.getByText('Markdown')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'a link' })).toHaveAttribute(
      'href',
      'https://example.com'
    )
    expect(
      screen.getByText('This diagram could not be displayed.')
    ).toBeInTheDocument()
  })
})
