/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DocsPageDetail } from '@876/projects/contracts'

import { DocsCodePanel } from './docs-code-panel.js'
import { DocsFields } from './docs-fields.js'
import { DocsSectionBody } from './docs-section-body.js'
import { DocsShell } from './docs-shell.js'
import { DocsUnitNav } from './docs-unit-nav.js'
import { DocsDetail } from './docs-data.js'

describe('DocsFields', () => {
  it('renders stored endpoint scopes under Permissions without changing the stored fields', () => {
    const fields = {
      method: 'GET',
      path: '/invoices',
      scopes: ['invoices:read'],
    }
    const { rerender } = render(<DocsFields kind="endpoint" fields={fields} />)
    expect(
      screen.getByRole('heading', { name: 'Permissions' })
    ).toBeInTheDocument()
    expect(screen.getByText('invoices:read')).toBeInTheDocument()
    expect(screen.queryByText('Scopes')).toBeNull()
    expect(fields.scopes).toEqual(['invoices:read'])
    rerender(
      <DocsFields
        kind="endpoint"
        fields={{ ...fields, permissions: ['invoices:write'] }}
      />
    )
    expect(screen.getByText('invoices:write')).toBeInTheDocument()
    expect(screen.queryByText('invoices:read')).toBeNull()
  })
  it('renders an sdk-method as tables and lists', () => {
    render(
      <DocsFields
        kind="sdk-method"
        fields={{
          signature: 'list(id: string)',
          parameters: [
            {
              name: 'id',
              type: 'string',
              required: true,
              default: null,
              description: 'The id',
            },
          ],
          errors: [{ code: 'E1', when: 'never' }],
        }}
      />
    )
    expect(
      screen.getByRole('columnheader', { name: 'Description' })
    ).toBeInTheDocument()
    expect(screen.getByText('string').tagName).toBe('CODE')
    expect(screen.getByText('The id')).toBeInTheDocument()
    expect(screen.getByText('list(id: string)')).toBeInTheDocument()
  })
  it('renders business-rule status and open questions', () => {
    const { rerender } = render(
      <DocsFields
        kind="business-rule"
        fields={{
          rule: 'Pay on time',
          status: 'observed',
          openQuestions: ['Grace period?'],
        }}
      />
    )
    expect(screen.getByText('Observed in code')).toBeInTheDocument()
    expect(screen.getByText('Open questions')).toBeInTheDocument()
    expect(screen.getByText('Grace period?')).toBeInTheDocument()
    rerender(
      <DocsFields kind="business-rule" fields={{ status: 'specified' }} />
    )
    expect(screen.getByText('Specified')).toBeInTheDocument()
    rerender(
      <DocsFields kind="business-rule" fields={{ status: 'undefined' }} />
    )
    expect(screen.getByText('Undecided')).toBeInTheDocument()
  })
})

describe('DocsSectionBody', () => {
  it('shows a notice for an invalid exhibit and keeps surrounding text', () => {
    render(
      <DocsSectionBody
        markdown={'Before\n\n```exhibit diagram.flow\n{not json\n```\n\nAfter'}
      />
    )
    expect(
      screen.getByText('This diagram could not be displayed.')
    ).toBeInTheDocument()
    expect(screen.getByText('Before')).toBeInTheDocument()
    expect(screen.getByText('After')).toBeInTheDocument()
  })
  it('shows a notice for an unknown exhibit type', () => {
    render(<DocsSectionBody markdown={'```exhibit nope\n{}\n```'} />)
    expect(screen.getByRole('status')).toHaveTextContent(
      'could not be displayed'
    )
  })
})

describe('DocsCodePanel', () => {
  const ts = { language: 'typescript', title: 'List', code: 'a()' }
  const py = { language: 'python', title: 'List', code: 'b()' }
  it('hides tabs for one language', () => {
    render(<DocsCodePanel examples={[ts]} />)
    expect(screen.queryByRole('tab')).toBeNull()
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument()
    expect(screen.getByText('List')).toBeInTheDocument()
  })
  it('switches language tabs', () => {
    render(<DocsCodePanel examples={[ts, py]} />)
    expect(screen.getAllByRole('tab')).toHaveLength(2)
    expect(screen.getByText('a()')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'python' }))
    expect(screen.getByText('b()')).toBeInTheDocument()
  })
})

describe('DocsShell aside', () => {
  it('prefers aside over toc', () => {
    render(
      <DocsShell nav={<nav />} toc={<div>TOC</div>} aside={<div>PANEL</div>}>
        <p>x</p>
      </DocsShell>
    )
    expect(screen.getByText('PANEL')).toBeInTheDocument()
    expect(screen.queryByText('TOC')).toBeNull()
  })
})

describe('DocsUnitNav', () => {
  it('renders entity groups with exact section labels', () => {
    render(
      <DocsUnitNav
        base="/docs"
        activeId="p1"
        groups={[
          {
            id: 'e',
            name: 'Web app',
            children: [],
            sections: [
              {
                label: 'Business rules',
                pages: [
                  {
                    id: 'p1',
                    key: 'k1',
                    title: 'Late fee',
                    summary: null,
                    mode: 'reference',
                    lifecycle: 'active',
                    entityId: 'e',
                    parentPageId: null,
                    navigationOrder: null,
                    unit: {
                      kind: 'business-rule',
                      unitKey: null,
                      status: 'stub',
                    },
                  },
                ],
              },
            ],
          },
        ]}
      />
    )
    expect(screen.getByText('Business rules')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Late fee' })).toHaveAttribute(
      'data-status',
      'stub'
    )
  })
})

describe('DocsDetail status', () => {
  const detail = {
    object: 'projects.docs-page-detail',
    page: {
      id: 'p',
      key: 'k',
      title: 'T',
      summary: null,
      projectId: 'prj',
      mode: 'reference',
      audience: 'developer',
      lifecycle: 'active',
      updatedAt: 1,
      sourceReferences: ['src/a.ts'],
    },
    sections: [],
    parents: [],
  } as unknown as DocsPageDetail
  it('shows stub callout with sources', () => {
    render(
      <DocsDetail
        detail={detail}
        unit={{ kind: null, unitKey: null, status: 'stub' }}
      />
    )
    expect(screen.getByText('Not yet documented')).toBeInTheDocument()
    expect(
      screen.getByText('This page fills in as agents change this code.')
    ).toBeInTheDocument()
    expect(screen.getByText('src/a.ts')).toBeInTheDocument()
  })
  it('shows draft and stale badges', () => {
    const { rerender } = render(
      <DocsDetail
        detail={detail}
        unit={{ kind: null, unitKey: null, status: 'draft' }}
      />
    )
    expect(
      screen.getByTitle('Verified when the change merges')
    ).toHaveTextContent('Draft')
    rerender(
      <DocsDetail
        detail={detail}
        unit={{ kind: null, unitKey: null, status: 'stale' }}
      />
    )
    expect(screen.getByText('Out of date')).toBeInTheDocument()
  })
})
