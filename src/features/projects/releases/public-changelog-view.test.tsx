/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { PublicChangelog } from '@876/projects/contracts'
import { PublicChangelogView } from './public-changelog-view.js'

const CHANGELOG: PublicChangelog = {
  object: 'projects.public_changelog',
  organizationSlug: 'acme',
  unitKey: 'billing',
  projectName: 'Billing Engine',
  items: [
    {
      version: '0.2.0',
      date: 1_700_000_000, // Nov 14, 2023 UTC
      headline: 'Zero-downtime exports',
      body: 'Export PDFs in the background.',
    },
  ],
}

describe('PublicChangelogView', () => {
  afterEach(cleanup)

  it('renders exact guidance copy for title, version heading, and feed links', () => {
    render(<PublicChangelogView changelog={CHANGELOG} />)

    expect(
      screen.getByRole('heading', { level: 1, name: 'Billing Engine changelog' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: '0.2.0 · Nov 14, 2023' })
    ).toBeInTheDocument()
    expect(screen.getByText('Zero-downtime exports')).toBeInTheDocument()
    expect(screen.getByText('Export PDFs in the background.')).toBeInTheDocument()

    expect(screen.getByRole('link', { name: 'RSS' })).toHaveAttribute(
      'href',
      '/public/changelog/acme/billing.rss'
    )
    expect(screen.getByRole('link', { name: 'Atom' })).toHaveAttribute(
      'href',
      '/public/changelog/acme/billing.atom'
    )
    expect(screen.getByRole('link', { name: 'JSON' })).toHaveAttribute(
      'href',
      '/public/changelog/acme/billing.json'
    )
  })
})
