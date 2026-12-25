import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { ResolvedPreference } from '@876/projects'
import { AgentTypesSection, withTypeChange } from './agent-types-section.js'

afterEach(cleanup)

const scope = { type: 'organization' as const, id: 'org_1' }

const stored = (value: unknown): ResolvedPreference => ({
  key: 'delegation.agentTypes',
  value,
  source: 'organization',
  sourceScopeId: 'org_1',
  lockedBy: null,
  revision: 3,
  enforced: true,
})

describe('AgentTypesSection', () => {
  it('lists every type with what it may do, without controls for a reader', () => {
    render(
      <AgentTypesSection
        resolved={stored({
          custom: [
            {
              key: 'security-reviewer',
              name: 'Security reviewer',
              base: 'reviewer',
            },
          ],
        })}
        scope={scope}
        canEdit={false}
        returnTo="/settings/agents"
      />
    )
    const items = screen.getAllByRole('listitem')
    expect(
      items.map((item) => within(item).getByText(/^[A-Z]/).textContent)
    ).toEqual([
      'Orchestrator',
      'Implementer',
      'Reviewer',
      'Verifier',
      'Researcher',
      'Planner',
      'Writer',
      'Security reviewer',
    ])
    expect(screen.getByText('commits and pushes, edits files')).toBeTruthy()
    expect(
      screen.getByText('security-reviewer, based on Reviewer')
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Add type' })).toBeNull()
  })

  it('opens the sheet with a form that saves the whole setting', () => {
    render(
      <AgentTypesSection
        resolved={stored({})}
        scope={scope}
        canEdit
        returnTo="/settings/agents"
      />
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[2]!)
    fireEvent.change(screen.getByLabelText('Extra instructions'), {
      target: { value: 'Check the tests too.' },
    })
    const form = screen.getByRole('button', { name: 'Save' }).closest('form')!
    expect(form.getAttribute('action')).toBe(
      '/api/preferences/delegation.agentTypes'
    )
    const value = (
      form.querySelector('input[name="value"]') as HTMLInputElement
    ).value
    expect(JSON.parse(value)).toEqual({
      types: { reviewer: { instructions: 'Check the tests too.' } },
    })
    expect(
      (form.querySelector('input[name="expectedRevision"]') as HTMLInputElement)
        .value
    ).toBe('3')
  })
})

describe('withTypeChange', () => {
  it('adds and replaces a custom type and drops an empty built-in change', () => {
    const added = withTypeChange(
      { types: { implementer: { route: 'codex:gpt-6' } } },
      { kind: 'new' },
      {
        instructions: '',
        route: '',
        needsPackages: false,
        custom: {
          key: 'security-reviewer',
          name: 'Security reviewer',
          base: 'reviewer',
        },
      }
    )
    expect(added.custom).toEqual([
      {
        key: 'security-reviewer',
        name: 'Security reviewer',
        base: 'reviewer',
        needsPackages: false,
      },
    ])
    const cleared = withTypeChange(
      added,
      { kind: 'built-in', key: 'implementer' },
      { instructions: '', route: '', needsPackages: true }
    )
    expect(cleared.types).toEqual({})
  })
})
