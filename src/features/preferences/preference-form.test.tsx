import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type {
  PreferenceDefinitionSummary,
  ResolvedPreference,
} from '@876/projects'
import { PreferenceForm } from './preference-form.js'

afterEach(cleanup)

const baseDef = (
  overrides: Partial<PreferenceDefinitionSummary>
): PreferenceDefinitionSummary => ({
  key: 'test.pref',
  label: 'Test Preference',
  description: 'Test description',
  scopes: ['organization'],
  group: 'planning',
  enforced: false,
  agentVisible: true,
  agentLabel: 'test',
  requiresFeature: null,
  default: 'val',
  jsonSchema: { type: 'string' },
  ...overrides,
})

describe('PreferenceForm', () => {
  it('renders only definitions for the scope', () => {
    const definitions: PreferenceDefinitionSummary[] = [
      baseDef({
        key: 'org.only',
        label: 'Org Only Setting',
        scopes: ['organization'],
      }),
      baseDef({
        key: 'project.only',
        label: 'Project Only Setting',
        scopes: ['project'],
      }),
      baseDef({
        key: 'user.only',
        label: 'User Only Setting',
        scopes: ['user'],
      }),
      baseDef({
        key: 'shared.org.project',
        label: 'Shared Org Project Setting',
        scopes: ['organization', 'project'],
      }),
    ]

    render(
      <PreferenceForm
        definitions={definitions}
        values={[]}
        scope={{ type: 'organization', id: 'org_1' }}
        canEdit={true}
        returnTo="/settings/agents"
      />
    )

    expect(screen.getByText('Org Only Setting')).toBeInTheDocument()
    expect(screen.getByText('Shared Org Project Setting')).toBeInTheDocument()
    expect(screen.queryByText('Project Only Setting')).not.toBeInTheDocument()
    expect(screen.queryByText('User Only Setting')).not.toBeInTheDocument()
  })

  it('shows controls by schema type', () => {
    const definitions: PreferenceDefinitionSummary[] = [
      baseDef({
        key: 'pref.enum',
        label: 'Enum Setting',
        jsonSchema: { type: 'string', enum: ['ask', 'never', 'always'] },
        default: 'ask',
      }),
      baseDef({
        key: 'pref.boolean',
        label: 'Boolean Setting',
        jsonSchema: { type: 'boolean' },
        default: true,
      }),
      baseDef({
        key: 'pref.number',
        label: 'Number Setting',
        jsonSchema: { type: 'integer', minimum: 1, maximum: 100 },
        default: 10,
      }),
      baseDef({
        key: 'pref.string',
        label: 'String Setting',
        jsonSchema: { type: 'string' },
        default: 'hello',
      }),
      baseDef({
        key: 'pref.json',
        label: 'JSON Array Setting',
        jsonSchema: { type: 'array' },
        default: ['item1', 'item2'],
      }),
    ]

    render(
      <PreferenceForm
        definitions={definitions}
        values={[]}
        scope={{ type: 'organization', id: 'org_1' }}
        canEdit={true}
        returnTo="/settings/agents"
      />
    )

    // Enum -> select
    const select = screen.getByRole('combobox', { name: 'Enum Setting' })
    expect(select).toBeInTheDocument()
    expect(select.tagName.toLowerCase()).toBe('select')

    // Boolean -> switch
    const switchControl = screen.getByRole('switch', {
      name: 'Boolean Setting',
    })
    expect(switchControl).toBeInTheDocument()

    // Number -> number input
    const numberInput = screen.getByRole('spinbutton', {
      name: 'Number Setting',
    })
    expect(numberInput).toBeInTheDocument()
    expect(numberInput).toHaveAttribute('type', 'number')
    expect(numberInput).toHaveAttribute('min', '1')
    expect(numberInput).toHaveAttribute('max', '100')

    // String -> text input
    const textInput = screen.getByRole('textbox', { name: 'String Setting' })
    expect(textInput).toBeInTheDocument()
    expect(textInput).toHaveAttribute('type', 'text')

    // JSON array -> textarea
    const textarea = screen.getByRole('textbox', { name: 'JSON Array Setting' })
    expect(textarea).toBeInTheDocument()
    expect(textarea.tagName.toLowerCase()).toBe('textarea')
  })

  it('disables locked rows', () => {
    const definitions: PreferenceDefinitionSummary[] = [
      baseDef({
        key: 'pref.locked',
        label: 'Locked Setting',
        jsonSchema: { type: 'string' },
      }),
      baseDef({
        key: 'pref.unlocked',
        label: 'Unlocked Setting',
        jsonSchema: { type: 'string' },
      }),
    ]

    const values: ResolvedPreference[] = [
      {
        key: 'pref.locked',
        value: 'locked-val',
        source: 'organization',
        sourceScopeId: 'org_1',
        lockedBy: 'organization',
        revision: 1,
        enforced: false,
      },
      {
        key: 'pref.unlocked',
        value: 'unlocked-val',
        source: 'project',
        sourceScopeId: 'prj_1',
        lockedBy: null,
        revision: 2,
        enforced: false,
      },
    ]

    render(
      <PreferenceForm
        definitions={definitions}
        values={values}
        scope={{ type: 'organization', id: 'org_1' }}
        canEdit={true}
        returnTo="/settings/agents"
      />
    )

    const lockedInput = screen.getByRole('textbox', { name: 'Locked Setting' })
    expect(lockedInput).toBeDisabled()

    const unlockedInput = screen.getByRole('textbox', {
      name: 'Unlocked Setting',
    })
    expect(unlockedInput).not.toBeDisabled()
  })

  it('disables all controls when canEdit is false', () => {
    const definitions: PreferenceDefinitionSummary[] = [
      baseDef({
        key: 'pref.readOnly',
        label: 'Read Only Setting',
        jsonSchema: { type: 'string' },
      }),
    ]

    render(
      <PreferenceForm
        definitions={definitions}
        values={[]}
        scope={{ type: 'organization', id: 'org_1' }}
        canEdit={false}
        returnTo="/settings/agents"
      />
    )

    const input = screen.getByRole('textbox', { name: 'Read Only Setting' })
    expect(input).toBeDisabled()
  })

  it('Reset appears only for values set at this scope', () => {
    const definitions: PreferenceDefinitionSummary[] = [
      baseDef({
        key: 'pref.atCurrentScope',
        label: 'Current Scope Setting',
        scopes: ['project'],
      }),
      baseDef({
        key: 'pref.atDefaultScope',
        label: 'Default Scope Setting',
        scopes: ['project'],
      }),
      baseDef({
        key: 'pref.atOrgScope',
        label: 'Org Scope Setting',
        scopes: ['project'],
      }),
    ]

    const values: ResolvedPreference[] = [
      {
        key: 'pref.atCurrentScope',
        value: 'custom-proj-val',
        source: 'project',
        sourceScopeId: 'prj_1',
        lockedBy: null,
        revision: 3,
        enforced: false,
      },
      {
        key: 'pref.atDefaultScope',
        value: 'default-val',
        source: 'default',
        sourceScopeId: null,
        lockedBy: null,
        revision: null,
        enforced: false,
      },
      {
        key: 'pref.atOrgScope',
        value: 'org-level-val',
        source: 'organization',
        sourceScopeId: 'org_1',
        lockedBy: null,
        revision: 1,
        enforced: false,
      },
    ]

    render(
      <PreferenceForm
        definitions={definitions}
        values={values}
        scope={{ type: 'project', id: 'prj_1', projectId: 'prj_1' }}
        canEdit={true}
        returnTo="/projects/prj_1/settings"
      />
    )

    // Reset button should appear exactly once, for pref.atCurrentScope
    const resetButtons = screen.getAllByRole('button', { name: 'Reset' })
    expect(resetButtons).toHaveLength(1)

    // Source labels check
    expect(screen.getByText('This project')).toBeInTheDocument()
    expect(screen.getByText('Default')).toBeInTheDocument()
    expect(screen.getByText('Organization')).toBeInTheDocument()
  })
})
