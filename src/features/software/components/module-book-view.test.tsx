/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { moduleBookFixture } from '../module-book-fixture'

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  updateStatement: vi.fn(),
  createExample: vi.fn(),
  reportProblem: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/client', () => ({
  client: {
    software: {
      updateStatement: mocks.updateStatement,
      createExample: mocks.createExample,
      reportProblem: mocks.reportProblem,
    },
  },
}))

const { ModuleBookView } = await import('./module-book-view')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.updateStatement.mockResolvedValue({ data: {}, error: null })
  mocks.createExample.mockResolvedValue({ data: {}, error: null })
  mocks.reportProblem.mockResolvedValue({ data: {}, error: null })
})
afterEach(cleanup)

describe('ModuleBookView', () => {
  it('shows only tabs that have content and marks the current one', () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct
      />
    )
    const nav = screen.getByRole('navigation', { name: 'Module sections' })
    const names = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent)
    expect(names).toEqual(['Overview', 'Rules', 'History'])
    expect(within(nav).getByRole('link', { name: 'Rules' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('writes the counts in words and the four facts as sentences', () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct={false}
      />
    )
    expect(
      screen.getByText('1 of 4 rules has a test · 1 differs · 1 question')
    ).toBeInTheDocument()
    const rule = screen.getByRole('article', {
      name: 'A late fee is 2 percent',
    })
    expect(within(rule).getAllByText('Agreed')).toHaveLength(2)
    expect(within(rule).getByText('Code does this')).toBeInTheDocument()
    expect(within(rule).getByText('Tested and passing')).toBeInTheDocument()
    expect(within(rule).getByText('Read by a person')).toBeInTheDocument()
    expect(within(rule).getByText('Ten days overdue')).toBeInTheDocument()
    expect(within(rule).getByText('Starting point')).toBeInTheDocument()
    expect(within(rule).getByText('Expected result')).toBeInTheDocument()
  })

  it('shows what was agreed and what the code does side by side, with the Issue', () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct={false}
      />
    )
    const rule = screen.getByRole('article', {
      name: 'Fees stop after 90 days',
    })
    const pair = within(rule).getByRole('group', {
      name: 'Agreed text and what the code does',
    })
    expect(within(pair).getByText('What was agreed')).toBeInTheDocument()
    expect(
      within(pair).getByText('The code keeps charging after 90 days.')
    ).toBeInTheDocument()
    expect(
      within(pair).getByRole('link', { name: /INV-7 Fees never stop/ })
    ).toHaveAttribute('href', '/issues/INV-7')
    expect(
      within(rule).getByText('Code does something else')
    ).toBeInTheDocument()
  })

  it('hides the owner actions from people without the permission', () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct={false}
      />
    )
    expect(screen.queryByRole('button', { name: 'Agree' })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Report a problem' })
    ).toBeNull()
  })

  it('agrees, marks reviewed and answers in one tap with the revision it read', async () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct
      />
    )
    const open = screen.getByRole('article', { name: 'Are weekends counted' })
    fireEvent.click(within(open).getByRole('button', { name: 'Agree' }))
    await waitFor(() =>
      expect(mocks.updateStatement).toHaveBeenCalledWith(
        'prj_a',
        'swst_question',
        expect.objectContaining({ intent: 'agreed', expectedRevision: 3 })
      )
    )

    const agreed = screen.getByRole('article', {
      name: 'A late fee is 2 percent',
    })
    expect(
      within(agreed).queryByRole('button', { name: 'Mark reviewed' })
    ).toBeNull()
    const second = screen.getByRole('article', {
      name: 'Fees stop after 90 days',
    })
    fireEvent.click(
      within(second).getByRole('button', { name: 'Mark reviewed' })
    )
    await waitFor(() =>
      expect(mocks.updateStatement).toHaveBeenCalledWith(
        'prj_a',
        'swst_differs',
        expect.objectContaining({ reviewed: true })
      )
    )

    fireEvent.click(within(open).getByRole('button', { name: 'Answer' }))
    expect(
      within(open).getByRole('textbox', { name: 'Your answer' })
    ).toHaveValue('Yes, every calendar day counts.')
    fireEvent.click(within(open).getByRole('button', { name: 'Save answer' }))
    await waitFor(() =>
      expect(mocks.updateStatement).toHaveBeenLastCalledWith(
        'prj_a',
        'swst_question',
        expect.objectContaining({ intent: 'agreed', question: null })
      )
    )
  })

  it('adds an example from plain fields and reports a problem', async () => {
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct
      />
    )
    const rule = screen.getByRole('article', {
      name: 'A late fee is 2 percent',
    })
    fireEvent.click(
      within(rule).getByRole('button', { name: 'Add an example' })
    )
    fireEvent.change(within(rule).getByLabelText('Name'), {
      target: { value: 'Weekend' },
    })
    fireEvent.change(within(rule).getByLabelText('Starting point'), {
      target: { value: 'Due on Friday' },
    })
    fireEvent.change(within(rule).getByLabelText('Action'), {
      target: { value: 'Monday passes' },
    })
    fireEvent.change(within(rule).getByLabelText('Expected result'), {
      target: { value: 'Fee is 2 percent' },
    })
    fireEvent.click(within(rule).getByRole('button', { name: 'Add example' }))
    await waitFor(() =>
      expect(mocks.createExample).toHaveBeenCalledWith(
        'prj_a',
        expect.objectContaining({
          entity: 'late-fees',
          statement: 'swst_full',
          given: 'Due on Friday',
          when: 'Monday passes',
          then: 'Fee is 2 percent',
        })
      )
    )

    fireEvent.click(
      within(rule).getByRole('button', { name: 'Report a problem' })
    )
    fireEvent.change(within(rule).getByLabelText('What is wrong'), {
      target: { value: 'Fee is 3 percent' },
    })
    fireEvent.click(
      within(rule).getByRole('button', { name: 'Report problem' })
    )
    await waitFor(() =>
      expect(mocks.reportProblem).toHaveBeenCalledWith(
        'prj_a',
        'swst_full',
        expect.objectContaining({
          title: 'Fee is 3 percent',
          expectedRevision: 3,
        })
      )
    )
  })

  it('shows the server refusal instead of pretending the change worked', async () => {
    mocks.updateStatement.mockResolvedValue({
      data: null,
      error: { message: 'Only a signed-in person can agree.' },
    })
    render(
      <ModuleBookView
        book={moduleBookFixture()}
        projectId="prj_a"
        tab="rules"
        canAct
      />
    )
    const open = screen.getByRole('article', { name: 'Are weekends counted' })
    fireEvent.click(within(open).getByRole('button', { name: 'Reject' }))
    expect(await within(open).findByRole('alert')).toHaveTextContent(
      'Only a signed-in person can agree.'
    )
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('says when the module is gone from the code and keeps the overview readable', () => {
    render(
      <ModuleBookView
        book={moduleBookFixture({ missingSource: true })}
        projectId="prj_a"
        tab={undefined}
        canAct
      />
    )
    expect(screen.getByRole('status')).toHaveTextContent(
      'no longer found in the code'
    )
    expect(screen.getByText('Late fees uses Invoices.')).toBeInTheDocument()
    expect(screen.getByText('It never refunds a fee')).toBeInTheDocument()
  })

  it('shows linked decision number and title on Overview, Rules, Settings and Technical tabs', () => {
    const book = moduleBookFixture({
      bindings: [
        {
          id: 'lnk_code',
          role: 'implementation',
          label: null,
          rangeStart: null,
          rangeEnd: null,
          observedRevision: null,
          verifiedAt: null,
          verifiedByKind: null,
          freshness: 'current',
          freshnessReason: null,
          source: null,
          binding: {
            id: 'bnd_1',
            kind: 'path',
            locator: 'src/fees.ts',
            symbolName: null,
            symbolKind: null,
            language: null,
            repositoryId: null,
          },
        },
      ],
      settings: [
        {
          entity: {
            id: 'swent_set',
            key: 'grace-days',
            name: 'Grace days',
            summary: null,
          },
          setting: {
            object: 'projects.software-setting',
            id: 'swset_1',
            projectId: 'prj_a',
            entityId: 'swent_set',
            scope: 'organization',
            valueType: 'number',
            defaultValue: 7,
            allowedValues: null,
            owningService: null,
            storageLocation: null,
            precedence: [],
            readPermission: null,
            changePermission: null,
            effectOnExisting: 'new-only',
            revision: 1,
            createdAt: 1,
            updatedAt: 2,
          },
          needsReview: true,
        },
      ],
      decisionLinks: [
        {
          targetType: 'statement',
          targetId: 'swst_full',
          id: 'dec_10',
          displayId: '#0010',
          title: 'Charge 2 percent late fee',
          status: 'accepted',
        },
        {
          targetType: 'software-setting',
          targetId: 'swset_1',
          id: 'dec_11',
          displayId: '#0011',
          title: 'Allow configurable grace window',
          status: 'accepted',
        },
        {
          targetType: 'software-setting-default',
          targetId: 'swset_1',
          id: 'dec_12',
          displayId: '#0012',
          title: 'Default grace window is 7 days',
          status: 'superseded',
        },
      ],
    })

    const { rerender } = render(
      <ModuleBookView book={book} projectId="prj_a" tab="overview" canAct={false} />
    )
    expect(
      screen.getAllByRole('link', { name: '#0010 Charge 2 percent late fee' })[0]
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_10')
    expect(
      screen.getByRole('link', { name: '#0011 Allow configurable grace window' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_11')
    expect(
      screen.getByRole('link', { name: '#0012 Default grace window is 7 days' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_12')

    rerender(
      <ModuleBookView book={book} projectId="prj_a" tab="rules" canAct={false} />
    )
    const rule = screen.getByRole('article', { name: 'A late fee is 2 percent' })
    expect(
      within(rule).getByRole('link', { name: '#0010 Charge 2 percent late fee' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_10')

    rerender(
      <ModuleBookView book={book} projectId="prj_a" tab="settings" canAct={false} />
    )
    expect(screen.getByText('Needs review')).toBeVisible()
    expect(
      screen.getByRole('link', { name: '#0011 Allow configurable grace window' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_11')
    expect(
      screen.getByRole('link', { name: '#0012 Default grace window is 7 days' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_12')

    rerender(
      <ModuleBookView book={book} projectId="prj_a" tab="technical" canAct={false} />
    )
    expect(
      screen.getByRole('link', { name: '#0010 Charge 2 percent late fee' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_10')
    expect(
      screen.getByRole('link', { name: '#0012 Default grace window is 7 days' })
    ).toHaveAttribute('href', '/projects/prj_a/decisions/dec_12')
  })
})
