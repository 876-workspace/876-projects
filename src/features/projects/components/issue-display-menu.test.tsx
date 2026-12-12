/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import {
  decodeIssueDisplayParam,
  createIssueDisplayState,
  type IssueDisplayState,
} from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

const { IssueDisplayMenu } = await import('./issue-display-menu.js')

const DISPLAY_KEY = '876:issues:display:org_1:user_1'

function renderMenu(
  display: IssueDisplayState = createIssueDisplayState()
) {
  return render(
    <IssueDisplayMenu
      action="/issues"
      display={display}
      orgId="org_1"
      userId="user_1"
    />
  )
}

function openMenu() {
  fireEvent.click(screen.getAllByRole('button', { name: 'Display' })[0])
}

function pushedDisplay(): IssueDisplayState | null {
  const url = new URL(mocks.push.mock.calls.at(-1)?.[0] ?? '', 'http://test')
  return decodeIssueDisplayParam(url.searchParams.get('d') ?? '')
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
  window.localStorage.clear()
})

afterEach(cleanup)

describe('IssueDisplayMenu', () => {
  it('hides and shows a property, serialising the choice into d and storage', () => {
    renderMenu()
    openMenu()

    fireEvent.click(screen.getByLabelText('Due date'))

    expect(mocks.push).toHaveBeenCalledTimes(1)
    const display = pushedDisplay()
    expect(display?.properties).toContain('dueDate')
    const stored = JSON.parse(
      window.localStorage.getItem(DISPLAY_KEY) ?? '{}'
    ) as IssueDisplayState
    expect(stored.properties).toContain('dueDate')
  })

  it('changes grouping and ordering with the existing readable params', () => {
    renderMenu()
    openMenu()

    fireEvent.change(screen.getByLabelText('Grouping'), {
      target: { value: 'status' },
    })

    const url = new URL(mocks.push.mock.calls.at(-1)?.[0] ?? '', 'http://test')
    expect(url.searchParams.get('group')).toBe('status')
    expect(pushedDisplay()?.group).toBe('status')
  })

  it('sets Closed and drops the cursor while preserving the active status', () => {
    mocks.search = 'status=completed&cursor=iss_previous'
    renderMenu()
    openMenu()
    expect(screen.getByRole('option', { name: 'Closed' })).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Ordering'), { target: { value: 'completed' } })
    const url = new URL(mocks.push.mock.calls.at(-1)?.[0] ?? '', 'http://test')
    expect(url.searchParams.get('status')).toBe('completed')
    expect(url.searchParams.get('order')).toBe('completed')
    expect(url.searchParams.has('cursor')).toBe(false)
    expect(pushedDisplay()?.order).toBe('completed')
  })

  it('toggles sub-issues and empty groups', () => {
    renderMenu()
    openMenu()

    fireEvent.click(screen.getByLabelText('Show sub-issues'))

    const display = pushedDisplay()
    expect(display?.showSubIssues).toBe(false)
    expect(display?.showEmptyGroups).toBe(false)
  })

  it('restores a stored preference when the URL has no display state', async () => {
    const stored = createIssueDisplayState({
      properties: ['identifier', 'labels'],
      group: 'project',
      order: 'created',
    })
    window.localStorage.setItem(DISPLAY_KEY, JSON.stringify(stored))

    renderMenu()

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledTimes(1))
    const url = new URL(mocks.replace.mock.calls[0][0], 'http://test')
    expect(url.searchParams.get('group')).toBe('project')
    expect(url.searchParams.get('order')).toBe('created')
    expect(decodeIssueDisplayParam(url.searchParams.get('d') ?? '')).toEqual(
      stored
    )
  })

  it('does not restore when the URL already carries a display choice', () => {
    window.localStorage.setItem(
      DISPLAY_KEY,
      JSON.stringify(createIssueDisplayState({ properties: ['labels'] }))
    )
    mocks.search = 'd=present'

    renderMenu()

    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
