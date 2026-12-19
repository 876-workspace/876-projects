import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DocsPublicationList } from './docs-publication-list.js'

afterEach(cleanup)

describe('DocsPublicationList', () => {
  it('shows each publication with its kind, pages, update and visibility, and links it', () => {
    render(
      <DocsPublicationList
        cards={[
          {
            state: 'written',
            key: 'dpbk_api',
            title: '876 Projects API reference',
            kindLabel: 'API reference',
            href: '/projects/prj_1/docs/876-projects-api-reference',
            pageCount: 12,
            updatedAt: 1766150000,
            visibility: 'internal',
          },
          {
            state: 'missing',
            key: 'missing:error-reference',
            title: '876 Projects Error reference',
            kindLabel: 'Error reference',
            reason: 'The project has 40 error codes.',
          },
        ]}
      />
    )
    const list = screen.getByRole('list', { name: 'Publications' })
    const [written, missing] = within(list).getAllByRole('listitem')
    expect(
      within(written!).getByRole('link', { name: '876 Projects API reference' })
    ).toHaveAttribute('href', '/projects/prj_1/docs/876-projects-api-reference')
    expect(written).toHaveTextContent('API reference')
    expect(written).toHaveTextContent('Pages12')
    expect(written).toHaveTextContent('VisibilityInternal')
    expect(missing).toHaveTextContent('Not written yet')
    expect(missing).toHaveTextContent('The project has 40 error codes.')
    expect(within(missing!).queryByRole('link')).toBeNull()
    expect(within(missing!).queryByRole('button')).toBeNull()
  })

  it('says so when there is nothing to list', () => {
    render(<DocsPublicationList cards={[]} />)
    expect(
      screen.getByText('No documentation is published for this project yet.')
    ).toBeInTheDocument()
  })
})
