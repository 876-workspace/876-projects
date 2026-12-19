/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { DocsErrorReferenceEntry } from '@876/projects/contracts'

import { DocsCoveragePanel, coveragePercent } from './docs-coverage-panel.js'
import { DocsEndpointErrors } from './docs-endpoint-contract.js'
import { DocsErrorDetail } from './docs-error-detail.js'
import {
  DocsErrorReferenceTable,
  filterErrorReference,
} from './docs-error-reference.js'
import { DocsSdkMethod } from './docs-sdk-reference.js'

afterEach(cleanup)

const entry = (
  code: string,
  overrides: Partial<DocsErrorReferenceEntry> = {}
): DocsErrorReferenceEntry => ({
  code,
  domain: code.split('/')[0] ?? null,
  service: 'apps/api',
  status: 403,
  category: 'authorization',
  retryable: false,
  message: null,
  sdkName: null,
  annotation: null,
  state: 'missing',
  endpoints: [],
  sdkMethods: [],
  ...overrides,
})

const ENTRIES = [
  entry('api/forbidden'),
  entry('api/rate-limited', {
    status: 429,
    category: 'rate-limit',
    retryable: true,
  }),
  entry('billing/card-declined', {
    service: 'apps/billing',
    status: 402,
    category: 'payment',
    retryable: null,
  }),
]

const BASE = '/projects/prj/docs'
const PUB = `${BASE}/error-reference`

describe('error reference filters (D05)', () => {
  it('keeps the codes that match every set filter', () => {
    expect(
      filterErrorReference(ENTRIES, { service: 'apps/api' }).map((e) => e.code)
    ).toEqual(['api/forbidden', 'api/rate-limited'])
    expect(
      filterErrorReference(ENTRIES, { retryable: 'true' }).map((e) => e.code)
    ).toEqual(['api/rate-limited'])
    expect(
      filterErrorReference(ENTRIES, { retryable: 'unknown' }).map((e) => e.code)
    ).toEqual(['billing/card-declined'])
    expect(
      filterErrorReference(ENTRIES, { status: '402', category: 'payment' }).map(
        (e) => e.code
      )
    ).toEqual(['billing/card-declined'])
  })

  it('filters the table by status and category', () => {
    render(<DocsErrorReferenceTable entries={ENTRIES} publicationBase={PUB} />)
    const table = screen.getByTestId('docs-error-reference')
    expect(within(table).getAllByRole('row')).toHaveLength(4)
    fireEvent.change(within(table).getByLabelText('Category'), {
      target: { value: 'rate-limit' },
    })
    expect(within(table).getAllByRole('row')).toHaveLength(2)
    expect(table).toHaveTextContent('1 of 3 codes')
    fireEvent.change(within(table).getByLabelText('Status'), {
      target: { value: '403' },
    })
    expect(table).toHaveTextContent('No error codes match these filters.')
  })
})

describe('one code in all four places (D05)', () => {
  it('lists, details and links api/forbidden from the endpoint and SDK method pages', () => {
    const code = 'api/forbidden'
    const { unmount } = render(
      <DocsErrorReferenceTable entries={ENTRIES} publicationBase={PUB} />
    )
    const row = document.getElementById(code)!
    expect(within(row).getByRole('link', { name: code })).toHaveAttribute(
      'href',
      `${PUB}/api/forbidden`
    )
    unmount()

    render(
      <DocsErrorDetail
        base={BASE}
        entry={entry(code, {
          sdkName: 'ForbiddenError',
          annotation: {
            meaning: 'The caller has no permission.',
            trigger: null,
            recovery: 'Ask an admin for the role.',
            notes: null,
          },
          endpoints: [
            {
              entityKey: 'endpoint:apps/api/GET /v1/issues',
              method: 'GET',
              path: '/v1/issues',
              pageKey: 'api/issues/list',
            },
          ],
          sdkMethods: [
            {
              entityKey: 'sdk-method:packages/sdk/issues.list',
              name: 'issues.list',
              pageKey: null,
            },
          ],
        })}
      />
    )
    const detail = screen.getByTestId('docs-error-detail')
    expect(within(detail).getByRole('heading', { level: 1 })).toHaveTextContent(
      code
    )
    expect(detail).toHaveTextContent('The caller has no permission.')
    expect(
      within(detail).getByRole('heading', { name: 'When it happens' })
        .parentElement
    ).toHaveTextContent('Not documented yet')
    expect(
      within(detail).getByRole('link', { name: 'GET /v1/issues' })
    ).toHaveAttribute('href', `${BASE}/api/issues/list`)
    expect(detail).toHaveTextContent('issues.list')
    expect(detail).toHaveTextContent('Thrown as ForbiddenError')
    cleanup()

    render(
      <DocsEndpointErrors
        base={BASE}
        raises={[{ code, status: 403, message: null }]}
      />
    )
    expect(screen.getByRole('link', { name: code })).toHaveAttribute(
      'href',
      `${PUB}#api%2Fforbidden`
    )
    cleanup()

    render(
      <DocsSdkMethod
        base={BASE}
        contract={{
          kind: 'sdk-method',
          entityKey: 'sdk-method:packages/sdk/issues.list',
          qualifiedName: 'projects.issues.list',
          signature: null,
          parameters: [],
          returns: { type: null, typePageKey: null, delivery: null },
          endpoint: null,
          raises: [{ code, status: 403, message: null }],
        }}
      />
    )
    expect(screen.getByRole('link', { name: code })).toHaveAttribute(
      'href',
      `${PUB}#api%2Fforbidden`
    )
  })
})

describe('coverage panel (D11)', () => {
  it('shows the current share and the non-zero states', () => {
    const counts = {
      missing: 2,
      partial: 1,
      current: 1,
      outdated: 0,
      unverified: 0,
      excluded: 3,
    }
    expect(coveragePercent(counts)).toBe(25)
    render(<DocsCoveragePanel counts={counts} maintainHref="/maintain" />)
    const panel = screen.getByTestId('docs-coverage-panel')
    expect(panel).toHaveTextContent('Coverage · 25% current')
    expect(panel).toHaveTextContent('Missing2')
    expect(panel).toHaveTextContent('Excluded3')
    expect(panel).not.toHaveTextContent('Outdated')
    expect(
      within(panel).getByRole('link', { name: 'Open the coverage list' })
    ).toHaveAttribute('href', '/maintain')
  })
})
