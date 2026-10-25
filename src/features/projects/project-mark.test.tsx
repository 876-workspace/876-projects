import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { ProjectMark } from './project-mark.js'

it('uses name initials with an accessible project label', () => {
  render(<ProjectMark name="876 Projects" />)
  expect(screen.getByRole('img', { name: '876 Projects' }).textContent).toBe(
    '8P'
  )
})
