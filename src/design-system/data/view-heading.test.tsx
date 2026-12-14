import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ViewHeading, viewLabel } from './view-heading'

const navigation = vi.hoisted(() => ({
  params: new URLSearchParams(),
  update: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/users',
  useSearchParams: () => navigation.params,
  useRouter: () => ({ refresh: navigation.refresh }),
}))
vi.mock('@/lib/client/view-preferences', () => ({
  updateViewPreference: navigation.update,
  fetchViewPreference: vi.fn().mockResolvedValue({ defaultViewRef: null, favoriteViewRefs: [] }),
}))
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }))

const options = [
  { value: 'all', label: 'All Users' },
  { value: 'active', label: 'Active Users' },
  { value: 'suspended', label: 'Suspended Users', count: 8 },
  { value: 'inactive', label: 'Inactive Users', disabled: true },
]

describe('ViewHeading', () => {
  beforeEach(() => {
    cleanup()
    navigation.params = new URLSearchParams()
    navigation.update.mockReset()
  })

  it('resolves unknown values to the default and exposes the selected item', async () => {
    navigation.params = new URLSearchParams('status=banana')
    render(<ViewHeading label="Users" options={options} />)
    expect(screen.getByRole('heading')).toHaveTextContent(/^Users$/)
    expect(
      screen.getByRole('button', { name: 'Change users view' })
    ).toHaveTextContent('Active')
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    expect(
      screen.getByRole('menuitem', { name: 'Active Users' })
    ).toHaveAttribute('aria-current', 'true')
    expect(
      screen.getByRole('menuitem', { name: /Suspended Users/ })
    ).toHaveTextContent('8')
    expect(
      screen.getByRole('menuitem', { name: 'Inactive Users' })
    ).toHaveAttribute('aria-disabled', 'true')
    await user.keyboard('{Escape}')
  })

  it('preserves unrelated parameters, resets cursors and omits the default', async () => {
    navigation.params = new URLSearchParams(
      'status=active&after=abc&before=xyz&q=raheem'
    )
    render(<ViewHeading label="Users" options={options} basePath="/users" />)
    expect(screen.getByRole('heading')).toHaveTextContent(/^Users$/)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    expect(
      screen.getByRole('menuitem', { name: /Suspended Users/ })
    ).toHaveAttribute('href', '/users?status=suspended&q=raheem')
    expect(
      screen.getByRole('menuitem', { name: 'Active Users' })
    ).toHaveAttribute('href', '/users?q=raheem')
    await user.keyboard('{Escape}')
  })

  it('supports a custom parameter and list path', async () => {
    navigation.params = new URLSearchParams('type=active&q=test')
    render(
      <ViewHeading
        label="Users"
        options={options}
        paramKey="type"
        basePath="/directory"
      />
    )
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menuitem', { name: 'All Users' })).toHaveAttribute(
      'href',
      '/directory?q=test'
    )
  })

  it('preserves the separate selector layout for existing callers', () => {
    render(<ViewHeading label="Users" options={options} />)
    expect(screen.getByRole('heading', { name: 'Users' })).toBeVisible()
    expect(
      screen.getByRole('navigation', { name: 'Users views' })
    ).toBeInTheDocument()
  })

  it('shows the selected view in the heading without a phone chip row', () => {
    navigation.params = new URLSearchParams('status=suspended&q=raheem')
    render(
      <ViewHeading
        titleDropdown
        label="Users"
        options={options}
        basePath="/users"
      />
    )

    expect(
      screen.getByRole('heading', { name: 'Suspended Users' })
    ).toBeVisible()
    expect(screen.queryByRole('navigation', { name: 'Users views' })).toBeNull()
    expect(screen.queryByRole('link')).toBeNull()
  })

  it('renders a plain page title when there is one view or none', () => {
    render(<ViewHeading label="Users" options={[options[0]!]} />)
    expect(screen.getByRole('heading')).toHaveTextContent('Users')
    expect(screen.queryByRole('navigation')).toBeNull()
  })

  it('supports grouped sections and searchable view filtering', async () => {
    const sections = [
      {
        label: 'DEFAULT VIEWS',
        views: [
          { value: 'all', label: 'All Users' },
          { value: 'active', label: 'Active Users' },
        ],
      },
      {
        label: 'SAVED VIEWS',
        views: [
          { value: 'recent', label: 'Recently joined' },
          { value: 'no-org', label: 'Without organization' },
        ],
      },
    ]

    render(
      <ViewHeading
        label="Users"
        sections={sections}
        searchable
        basePath="/users"
      />
    )
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')

    expect(screen.getByText('DEFAULT VIEWS')).toBeInTheDocument()
    expect(screen.getByText('SAVED VIEWS')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Search views...')).toBeInTheDocument()

    // Type in the search box to filter views
    await user.type(screen.getByPlaceholderText('Search views...'), 'Recent')
    expect(
      screen.getByRole('menuitem', { name: 'Recently joined' })
    ).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'All Users' })).toBeNull()
  })

  it('favorites a view without selecting it and keeps explicit links', async () => {
    navigation.update.mockResolvedValue({
      defaultViewRef: null,
      favoriteViewRefs: ['system:active'],
    })
    render(<ViewHeading label="Users" options={options} resource="users" initialPreference={{ defaultViewRef: null, favoriteViewRefs: [] }} />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByRole('menuitem', { name: 'All Users' })).toHaveAttribute(
      'href',
      '/users?status=all'
    )
    await user.click(
      screen.getByRole('menuitem', { name: 'Add Active Users to favorites' })
    )
    expect(navigation.update).toHaveBeenCalledWith(
      'users',
      'favorite',
      'system:active'
    )
    expect(screen.getByRole('heading')).toHaveTextContent(/^Users$/)
    expect(await screen.findByText('Favorites')).toBeInTheDocument()
  })

  it('offers favorite and default actions on saved and linked standard rows', async () => {
    navigation.update
      .mockResolvedValueOnce({
        defaultViewRef: null,
        favoriteViewRefs: ['saved:view_1'],
      })
      .mockResolvedValueOnce({
        defaultViewRef: 'system:mine',
        favoriteViewRefs: ['saved:view_1'],
      })
    render(<ViewHeading titleDropdown label="Issues" resource="issues.status" initialPreference={{ defaultViewRef: null, favoriteViewRefs: [] }} sections={[
      { label: 'Standard views', views: [{ value: 'mine', label: 'My Issues', href: '/issues?view=mine' }] },
      { label: 'Saved views', views: [{ value: 'view_1', label: 'My saved work', href: '/issues?view=view_1', viewRef: 'saved:view_1' }] },
    ]} />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change issues view' }).focus()
    await user.keyboard('{Enter}')
    expect(await screen.findByText('Standard views')).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Add My saved work to favorites' }))
    expect(navigation.update).toHaveBeenNthCalledWith(1, 'issues.status', 'favorite', 'saved:view_1')
    expect(await screen.findByRole('menuitem', { name: 'Remove My saved work from favorites' })).toBeInTheDocument()
    await user.click(screen.getByRole('menuitem', { name: 'Make “My Issues” my default' }))
    expect(navigation.update).toHaveBeenNthCalledWith(2, 'issues.status', 'set-default', 'system:mine')
  })

  it('pins a selected view in its existing menu, excluding unavailable refs', async () => {
    navigation.update.mockResolvedValue({
      defaultViewRef: null,
      favoriteViewRefs: [],
      pinnedViewRefs: ['saved:gone', 'system:active'],
    })
    render(<ViewHeading titleDropdown label="Users" options={options}
      resource="issues.status" enablePins initialPreference={{ defaultViewRef: null, favoriteViewRefs: [] }}
    />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    await user.click(screen.getByRole('menuitem', { name: 'Pin this view' }))
    expect(navigation.update).toHaveBeenCalledWith('issues.status', 'pin', 'system:active')
    expect(await screen.findByText('Pinned views')).toBeInTheDocument()
    expect(screen.getAllByRole('menuitem', { name: 'Active Users' })).toHaveLength(1)
    expect(screen.queryByText('saved:gone')).not.toBeInTheDocument()
  })

  it('rolls back a favorite if persistence fails', async () => {
    navigation.update.mockRejectedValue(new Error('unavailable'))
    render(<ViewHeading label="Users" options={options} resource="users" />)
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    await user.click(
      screen.getByRole('menuitem', { name: 'Add Active Users to favorites' })
    )
    expect(
      await screen.findByRole('menuitem', {
        name: 'Add Active Users to favorites',
      })
    ).toBeInTheDocument()
    expect(screen.queryByText('Favorites')).toBeNull()
  })

  it('marks the current default and can make the selected view the default', async () => {
    navigation.params = new URLSearchParams('status=active')
    navigation.update.mockResolvedValue({
      defaultViewRef: 'system:all',
      favoriteViewRefs: [],
    })
    render(
      <ViewHeading
        label="Users"
        options={options}
        resource="users"
        initialPreference={{
          defaultViewRef: 'system:all',
          favoriteViewRefs: [],
        }}
      />
    )
    const user = userEvent.setup()
    screen.getByRole('button', { name: 'Change users view' }).focus()
    await user.keyboard('{Enter}')
    expect(screen.getByText('Default')).toBeInTheDocument()
    navigation.update.mockResolvedValue({
      defaultViewRef: 'system:active',
      favoriteViewRefs: [],
    })
    await user.click(
      screen.getByRole('menuitem', { name: 'Make “Active Users” my default' })
    )
    expect(navigation.update).toHaveBeenCalledWith(
      'users',
      'set-default',
      'system:active'
    )
  })

  it('uses shared PageTitle and applies text-title and appearance-none to the titleDropdown trigger button', () => {
    render(
      <ViewHeading
        titleDropdown
        label="Projects"
        options={[
          { value: 'active', label: 'Active projects' },
          { value: 'all', label: 'All projects' },
        ]}
        basePath="/projects"
      />
    )

    const heading = screen.getByRole('heading', {
      level: 1,
      name: 'Active projects',
    })
    expect(heading).toHaveAttribute('data-slot', 'page-title')
    expect(heading).toHaveClass('text-title', 'text-fg')

    const trigger = screen.getByRole('button', { name: 'Change projects view' })
    expect(trigger).toHaveClass('text-title', 'text-fg', 'appearance-none')
  })
})

describe('viewLabel', () => {
  it('drops the page name the title already says', () => {
    expect(viewLabel({ value: 'a', label: 'Suspended Users' }, 'Users')).toBe(
      'Suspended'
    )
    expect(viewLabel({ value: 'a', label: 'All apps' }, 'Apps')).toBe('All')
  })

  it('keeps a label that does not end with the page name', () => {
    expect(viewLabel({ value: 'a', label: 'Recently joined' }, 'Users')).toBe(
      'Recently joined'
    )
    expect(viewLabel({ value: 'a', label: 'Users' }, 'Users')).toBe('Users')
  })
})
