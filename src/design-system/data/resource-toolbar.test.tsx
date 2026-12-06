import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

import { ResourceToolbar } from './resource-toolbar'

const mocks = vi.hoisted(() => ({ refresh: vi.fn() }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

/** The desktop buttons. The phone has its own copies in the floating capsule. */
function desktop() {
  return within(
    document.querySelector(
      '[data-slot="toolbar-desktop-actions"]'
    ) as HTMLElement
  )
}

/** The floating capsule shown below `md`. */
function capsule() {
  return within(
    document.querySelector('[data-slot="floating-actions"]') as HTMLElement
  )
}

async function openActions() {
  await userEvent
    .setup()
    .click(desktop().getByRole('button', { name: 'More actions' }))
  await screen.findByRole('menu')
}

describe('ResourceToolbar', () => {
  beforeEach(() => {
    cleanup()
    mocks.refresh.mockReset()
  })

  it('renders the title once', () => {
    render(<ResourceToolbar title="Customers" />)

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Customers'
    )
  })

  it('renders an interactive title without wrapping its heading and keeps actions', () => {
    render(
      <ResourceToolbar
        titleView={
          <h1>
            <button>All Users</button>
          </h1>
        }
        primaryLabel="Add"
      />
    )
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading')).toContainElement(
      screen.getByRole('button', { name: 'All Users' })
    )
    expect(desktop().getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(capsule().getByRole('button', { name: 'Add' })).toBeInTheDocument()
  })

  it('keeps a plain title and renders list filters outside the header', () => {
    const { container } = render(
      <ResourceToolbar title="Customers" filters={<button>Filter</button>} />
    )

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(
      screen.getByRole('heading', { name: 'Customers' })
    ).toBeInTheDocument()
    expect(
      container.querySelector('[data-slot="resource-toolbar"]')
    ).not.toContainElement(screen.getByRole('button', { name: 'Filter' }))
  })

  it('renders one More actions button on desktop and one in the capsule', () => {
    render(<ResourceToolbar title="Customers" refresh />)

    expect(
      desktop().getAllByRole('button', { name: 'More actions' })
    ).toHaveLength(1)
    expect(
      capsule().getAllByRole('button', { name: 'More actions' })
    ).toHaveLength(1)
  })

  it('renders the primary on desktop and in the capsule under its label', () => {
    render(<ResourceToolbar title="Customers" primaryLabel="Add" />)

    expect(desktop().getAllByRole('button', { name: 'Add' })).toHaveLength(1)
    expect(capsule().getAllByRole('button', { name: 'Add' })).toHaveLength(1)
  })

  it('links the capsule primary when the toolbar has a primary href', () => {
    render(
      <ResourceToolbar
        title="Customers"
        primaryLabel="Add"
        primaryHref="/customers/new"
      />
    )

    expect(capsule().getByRole('link', { name: 'Add' })).toHaveAttribute(
      'href',
      '/customers/new'
    )
  })

  it("leaves the primary out of the capsule when mobilePrimary is 'fab-owns-it'", () => {
    render(
      <ResourceToolbar
        title="Customers"
        primaryLabel="Add"
        mobilePrimary="fab-owns-it"
      />
    )

    expect(desktop().getByRole('button', { name: 'Add' })).toBeInTheDocument()
    expect(document.querySelector('[data-slot="floating-actions"]')).toBeNull()
  })

  it("renders no primary when its label is absent and mobilePrimary is 'button'", () => {
    render(<ResourceToolbar title="Customers" mobilePrimary="button" />)

    expect(
      screen.queryByRole('button', { name: 'Add' })
    ).not.toBeInTheDocument()
  })

  it("renders no primary when its label is absent and mobilePrimary is 'fab-owns-it'", () => {
    render(<ResourceToolbar title="Customers" mobilePrimary="fab-owns-it" />)

    expect(
      screen.queryByRole('button', { name: 'Add' })
    ).not.toBeInTheDocument()
  })

  it('renders refresh and the standard transfer actions once', async () => {
    render(<ResourceToolbar title="Customers" refresh />)
    await openActions()

    expect(screen.getAllByRole('menuitem', { name: 'Refresh' })).toHaveLength(1)
    expect(screen.getAllByRole('menuitem', { name: 'Import' })).toHaveLength(1)
    expect(screen.getAllByRole('menuitem', { name: 'Export' })).toHaveLength(1)
    expect(screen.getByRole('menuitem', { name: 'Import' })).toHaveAttribute(
      'data-disabled'
    )
    expect(screen.getByRole('menuitem', { name: 'Export' })).toHaveAttribute(
      'data-disabled'
    )
  })

  it('puts Refresh and the standard transfer actions in the capsule menu', async () => {
    render(<ResourceToolbar title="Customers" refresh />)
    await userEvent
      .setup()
      .click(capsule().getByRole('button', { name: 'More actions' }))

    expect(
      await screen.findByRole('menuitem', { name: 'Refresh' })
    ).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Import' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Export' })).toBeInTheDocument()
  })

  it('refreshes through the router once', async () => {
    render(<ResourceToolbar title="Customers" refresh />)
    await openActions()
    await userEvent
      .setup()
      .click(screen.getByRole('menuitem', { name: 'Refresh' }))

    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })

  it('renders supplied dropdown actions with their labels', async () => {
    render(
      <ResourceToolbar
        title="Customers"
        dropdownActions={[{ label: 'Archive' }, { label: 'Delete' }]}
      />
    )
    await openActions()

    expect(screen.getAllByRole('menuitem', { name: 'Archive' })).toHaveLength(1)
    expect(screen.getAllByRole('menuitem', { name: 'Delete' })).toHaveLength(1)
  })

  it('announces the description once, without a visible paragraph', () => {
    render(<ResourceToolbar title="Customers" description="All customers" />)

    expect(screen.getAllByText('All customers')).toHaveLength(1)
  })

  it('renders page toolbars through shared PageTitle and card toolbars as h2', () => {
    const { rerender } = render(<ResourceToolbar title="My Work" />)
    const heading = screen.getByRole('heading', { level: 1, name: 'My Work' })
    expect(heading).toHaveAttribute('data-slot', 'page-title')
    expect(heading).toHaveClass('text-title', 'text-fg')

    rerender(<ResourceToolbar title="Recent runs" variant="card" />)
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Recent runs' })
    ).toHaveClass('text-heading', 'text-fg')
  })
})
