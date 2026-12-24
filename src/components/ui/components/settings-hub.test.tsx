import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import {
  SETTINGS_HUB_ICON_KEYS,
  SettingsHub,
  type SettingsHubGroup,
  type SettingsHubItem,
} from './settings-hub.js'

const groups: SettingsHubGroup[] = [
  {
    label: 'Workspace',
    items: [
      {
        label: 'Teams',
        icon: 'teams',
        availability: 'available',
        href: '/settings/teams',
      },
      { label: 'Members', icon: 'members', availability: 'planned' },
    ],
  },
  {
    label: 'Requests',
    items: [
      {
        label: 'Priorities',
        icon: 'priorities',
        availability: 'available',
        href: '/settings/priorities',
      },
    ],
  },
]

describe('SettingsHub', () => {

  it('treats an available item without an href as planned', () => {
    const missingHref: SettingsHubGroup[] = [
      {
        label: 'Guard',
        items: [
          {
            label: 'No destination',
            icon: 'access',
            availability: 'available',
          },
        ],
      },
    ]

    render(<SettingsHub groups={missingHref} />)

    expect(
      screen.queryByRole('link', { name: 'No destination' })
    ).not.toBeInTheDocument()
    expect(screen.getByText('No destination').parentElement).toHaveTextContent(
      'Planned'
    )
  })

  it('resolves every exported icon key to an icon element', () => {
    const iconItems: SettingsHubItem[] = SETTINGS_HUB_ICON_KEYS.map((icon) => ({
      label: icon,
      icon,
      availability: 'planned',
    }))

    const { container } = render(
      <SettingsHub groups={[{ label: 'Icons', items: iconItems }]} />
    )

    expect(container.querySelectorAll('svg')).toHaveLength(
      SETTINGS_HUB_ICON_KEYS.length
    )
  })
})
