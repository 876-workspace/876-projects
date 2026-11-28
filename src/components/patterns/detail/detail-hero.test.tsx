/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { DetailHero } from './detail-hero.js'

afterEach(cleanup)

describe('DetailHero', () => {
  it('renders a phone-only hero card with icon, bold title, status, description, and middot-joined facts', () => {
    const { container } = render(
      <DetailHero
        icon={<div data-testid="hero-icon" />}
        title="876 Projects"
        status={<span>Active</span>}
        description="Project and issue tracking for 876 organizations."
        facts={['PROJ', null, '12 open issues', false, 'Owner: Raheem']}
      />
    )

    const hero = container.querySelector('[data-slot="detail-hero"]')
    expect(hero).toBeInTheDocument()
    expect(hero).toHaveClass('sm:hidden')
    expect(screen.getByTestId('hero-icon')).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 1, name: '876 Projects' })
    ).toHaveClass('projects-page-title')
    expect(screen.getByText('Active')).toBeInTheDocument()
    expect(
      screen.getByText('Project and issue tracking for 876 organizations.')
    ).toBeInTheDocument()
    expect(screen.getByText('PROJ')).toBeInTheDocument()
    expect(screen.getByText('12 open issues')).toBeInTheDocument()
    expect(screen.getByText('Owner: Raheem')).toBeInTheDocument()
  })

  it('renders a single responsive header in responsive mode without duplicating headings', () => {
    const { container } = render(
      <DetailHero
        responsive
        iconDesktop="hide"
        icon={<div data-testid="responsive-icon" />}
        eyebrow="Projects / PROJ"
        title="Console Design"
        status={<span>At risk</span>}
        description="Every page matches the Console."
        facts={['Lead: Ada', 'Target: Q2']}
        actions={<button type="button">Edit</button>}
      />
    )

    const hero = container.querySelector('[data-slot="detail-hero"]')
    expect(hero).toHaveAttribute('data-responsive', 'true')
    expect(hero).not.toHaveClass('sm:hidden')
    expect(
      screen.getAllByRole('heading', { level: 1, name: 'Console Design' })
    ).toHaveLength(1)
    expect(screen.getByText('Projects / PROJ')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})
