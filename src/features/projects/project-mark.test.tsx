import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ProjectMark } from './project-mark.js'

it('uses name initials with an accessible project label', () => {
  render(<ProjectMark name="876 Projects" />)
  expect(screen.getByRole('img', { name: '876 Projects' }).textContent).toBe(
    '8P'
  )
})

it.each(['icon', 'initials'] as const)(
  'shows a logo and falls back to %s on error',
  (kind) => {
    const fallback =
      kind === 'icon' ? ({ kind, key: 'layers' } as const) : { kind }
    const { container } = render(
      <ProjectMark
        name="876 Projects"
        identity={{
          icon: {
            kind: 'image',
            url: '/api/projects/prj_1/logo/file_1',
            alt: '876 Projects',
            fallback,
          },
        }}
      />
    )
    const image = screen.getByAltText('876 Projects')
    expect(image.getAttribute('src')).toBe('/api/projects/prj_1/logo/file_1')
    expect(image.classList.contains('object-cover')).toBe(true)
    fireEvent.error(image)
    expect(screen.queryByAltText('876 Projects')).toBeNull()
    expect(screen.getByRole('img', { name: '876 Projects' }).textContent).toBe(
      kind === 'initials' ? '8P' : ''
    )
    expect(Boolean(container.querySelector('svg'))).toBe(kind === 'icon')
  }
)
