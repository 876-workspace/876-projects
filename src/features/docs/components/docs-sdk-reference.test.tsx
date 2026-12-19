/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DocsPageDetail, DocsSdkContract } from '@876/projects/contracts'

import { DocsDetail, docsPagePanelExamples } from './docs-data.js'
import { DocsSdkUncovered } from './docs-sdk-reference.js'

vi.mock('@/lib/clients/projects', () => ({ projects: { docs: {} } }))
vi.mock('./docs-page-actions.js', () => ({ DocsPageActions: () => null }))

afterEach(cleanup)

function detail(
  kind: 'sdk-method' | 'type',
  title: string,
  sdk: DocsSdkContract
): DocsPageDetail {
  return {
    object: 'projects.docs-page-detail',
    placement: null,
    approval: { awaiting: false },
    page: {
      id: 'pg_1',
      key: `sdk/${title}`,
      projectId: 'prj',
      title,
      summary: null,
      mode: 'reference',
      audience: 'developer',
      visibility: 'internal',
      lifecycle: 'active',
      publishedRevisionId: 'rev_1',
      updatedAt: 1_700_000_000,
      unitKind: kind,
    },
    sections: [],
    parents: [],
    sdk,
  } as unknown as DocsPageDetail
}

const METHOD: DocsSdkContract = {
  kind: 'sdk-method',
  entityKey: 'sdk-method:packages/sdk/issues.list',
  qualifiedName: 'projects.issues.list',
  signature:
    'list(orgId: string, params?: IssueListParams): Promise<IssueList>',
  parameters: [
    {
      name: 'orgId',
      type: 'string',
      required: true,
      default: null,
      typePageKey: null,
    },
    {
      name: 'params',
      type: 'IssueListParams',
      required: false,
      default: null,
      typePageKey: 'sdk/types/issue-list-params',
    },
  ],
  returns: {
    type: 'Promise<IssueList>',
    typePageKey: 'sdk/types/issue-list',
    delivery: 'envelope',
  },
  endpoint: {
    entityKey: 'endpoint:services/api/GET /v1/issues',
    method: 'GET',
    path: '/v1/issues',
    pageKey: 'api/issues/list',
  },
  raises: [{ code: 'api/forbidden', status: 403, message: null }],
}

describe('SDK method page (D05)', () => {
  it('shows the call, signature, linked parameter and return types, delivery, errors and endpoint', () => {
    const page = detail('sdk-method', 'List issues', METHOD)
    const { container } = render(
      <DocsDetail
        detail={page}
        unit={{
          kind: 'sdk-method',
          unitKey: METHOD.entityKey,
          status: 'draft',
        }}
      />
    )
    const method = within(container).getByTestId('docs-sdk-method')
    expect(within(method).getByTestId('docs-sdk-call')).toHaveTextContent(
      'projects.issues.list'
    )
    expect(method).toHaveTextContent('list(orgId: string')
    expect(
      method.querySelector('[data-type-link="sdk/types/issue-list-params"]')
    ).toHaveAttribute('href', '/projects/prj/docs/sdk/types/issue-list-params')
    expect(
      method.querySelector('[data-type-link="sdk/types/issue-list"]')
    ).toHaveAttribute('href', '/projects/prj/docs/sdk/types/issue-list')
    expect(method.querySelector('[data-parameter="params"]')).toHaveTextContent(
      'Optional'
    )
    expect(within(method).getByTestId('docs-sdk-delivery')).toHaveTextContent(
      'data and error'
    )
    expect(
      within(method).getByRole('link', { name: 'api/forbidden' })
    ).toHaveAttribute(
      'href',
      '/projects/prj/docs/error-reference#api%2Fforbidden'
    )
    expect(
      within(method).getByRole('link', { name: 'GET /v1/issues' })
    ).toHaveAttribute('href', '/projects/prj/docs/api/issues/list')
    const [example] = docsPagePanelExamples(page, null)
    expect(example).toMatchObject({
      language: 'typescript',
      code: 'const { data, error } = await projects.issues.list(orgId, params)\nif (error) throw new Error(error.message)',
    })
  })
})

describe('type page (D05)', () => {
  it('shows a discriminated union with its discriminator and linked variant types', () => {
    const { container } = render(
      <DocsDetail
        detail={detail('type', 'SendResult', {
          kind: 'type',
          entityKey: 'type:packages/sdk/SendResult',
          name: 'SendResult',
          typeKind: 'type',
          properties: [],
          members: [
            {
              value: "{ status: 'sent'; messageId: string }",
              typePageKey: null,
            },
            {
              value: "{ status: 'failed'; error: SendError }",
              typePageKey: 'sdk/types/send-error',
            },
          ],
          discriminator: 'status',
        })}
        unit={{
          kind: 'type',
          unitKey: 'type:packages/sdk/SendResult',
          status: 'draft',
        }}
      />
    )
    const type = within(container).getByTestId('docs-sdk-type')
    expect(
      within(type).getByRole('heading', { name: 'Variants' })
    ).toBeInTheDocument()
    expect(
      within(type).getByTestId('docs-type-discriminator')
    ).toHaveTextContent('Variants are told apart by status.')
    expect(
      type.querySelector('[data-type-link="sdk/types/send-error"]')
    ).toHaveAttribute('href', '/projects/prj/docs/sdk/types/send-error')
  })

  it('shows properties with optionality and nullability', () => {
    const { container } = render(
      <DocsDetail
        detail={detail('type', 'Issue', {
          kind: 'type',
          entityKey: 'type:packages/sdk/Issue',
          name: 'Issue',
          typeKind: 'interface',
          properties: [
            {
              name: 'id',
              type: 'string',
              required: true,
              nullable: false,
              typePageKey: null,
            },
            {
              name: 'assignee',
              type: 'Person | null',
              required: false,
              nullable: true,
              typePageKey: 'sdk/types/person',
            },
          ],
          members: [],
          discriminator: null,
        })}
        unit={{
          kind: 'type',
          unitKey: 'type:packages/sdk/Issue',
          status: 'draft',
        }}
      />
    )
    const row = container.querySelector('[data-property="assignee"]')!
    expect(row).toHaveTextContent('Optional, nullable')
    expect(row.querySelector('a')).toHaveAttribute(
      'href',
      '/projects/prj/docs/sdk/types/person'
    )
  })
})

describe('No SDK method (D05)', () => {
  it('lists endpoints without an SDK method, linking written pages', () => {
    render(
      <DocsSdkUncovered
        base="/projects/prj/docs"
        endpoints={[
          {
            entityKey: 'endpoint:api/DELETE /v1/issues/:id',
            method: 'DELETE',
            path: '/v1/issues/:id',
            pageKey: 'api/issues/delete',
          },
          {
            entityKey: 'endpoint:api/GET /v1/health',
            method: 'GET',
            path: '/v1/health',
            pageKey: null,
          },
        ]}
      />
    )
    const list = screen.getByTestId('docs-sdk-uncovered')
    expect(
      within(list).getByRole('heading', { name: 'No SDK method' })
    ).toBeInTheDocument()
    expect(
      within(list).getByRole('link', { name: 'DELETE /v1/issues/:id' })
    ).toHaveAttribute('href', '/projects/prj/docs/api/issues/delete')
    expect(list).toHaveTextContent('GET /v1/health')
  })
})
