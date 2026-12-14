import { PROJECTS_MODULES } from '../product/modules.js'
import { moduleSetupPreferenceKey } from '../module-setup.js'
import { describe, expect, it } from 'vitest'
import {
  GANTT_HOLIDAYS_KEY,
  HOME_DESTINATION_KEY,
  PREFERENCE_CATALOG,
  ganttHolidayDates,
  homeDestinationSchema,
  modelSelectorSchema,
} from './catalog.js'
import { resolvePreference } from './resolver.js'

describe('PREFERENCE_CATALOG', () => {
  it('validates actual holiday dates and normalizes them for the Gantt response', () => {
    const definition = PREFERENCE_CATALOG.find(
      (item) => item.key === GANTT_HOLIDAYS_KEY
    )!
    expect(definition.scopes).toEqual(['organization', 'project'])
    expect(definition.schema.safeParse('2026-02-29').success).toBe(false)
    expect(definition.schema.safeParse('2026-04-31, 2026-12-25').success).toBe(
      false
    )
    expect(definition.schema.safeParse('2028-02-29').success).toBe(true)
    expect(ganttHolidayDates('2026-12-26, 2026-12-25, 2026-12-26')).toEqual([
      '2026-12-25',
      '2026-12-26',
    ])
    expect(ganttHolidayDates(undefined)).toEqual([])
  })

  it('defaults docs.depth to standard, enforced and agent-visible', () => {
    const definition = PREFERENCE_CATALOG.find((d) => d.key === 'docs.depth')!
    expect(definition).toMatchObject({
      default: 'standard',
      group: 'docs',
      enforced: true,
      agentVisible: true,
      agentLabel: 'docs depth',
    })
    expect(definition.scopes).toEqual(['organization', 'team', 'project'])
    for (const value of ['basic', 'standard', 'extensive'])
      expect(definition.schema.safeParse(value).success).toBe(true)
    expect(definition.schema.safeParse('other').success).toBe(false)
  })
  it('defaults docs.gate to off, enforced and agent-visible', () => {
    const definition = PREFERENCE_CATALOG.find((d) => d.key === 'docs.gate')!
    expect(definition).toMatchObject({
      default: 'off',
      group: 'docs',
      label: 'Finish work without documentation',
      description:
        'Whether a Run can complete successfully while required documentation is missing. Off: never blocked; what is missing is still shown. Contracts: blocked while a public interface is undocumented. All: blocked while any required page is missing.',
      enforced: true,
      agentVisible: true,
      agentLabel: 'docs gate',
    })
    expect(definition.scopes).toEqual(['organization', 'team', 'project'])
    for (const value of ['off', 'contracts', 'all'])
      expect(definition.schema.safeParse(value).success).toBe(true)
    expect(definition.schema.safeParse('other').success).toBe(false)
  })
  it('keeps Docs approval off by default and honors an organization lock', () => {
    const definition = PREFERENCE_CATALOG.find(
      (d) => d.key === 'docs.approval'
    )!
    expect(definition).toMatchObject({
      default: 'off',
      group: 'docs',
      enforced: true,
      agentVisible: true,
      agentLabel: 'docs approval',
    })
    expect(definition.scopes).toEqual(['organization', 'team', 'project'])
    expect(definition.schema.safeParse('on').success).toBe(true)
    expect(definition.schema.safeParse(true).success).toBe(false)
    expect(
      resolvePreference(
        definition,
        [
          {
            key: definition.key,
            scopeType: 'organization',
            scopeId: 'org',
            value: 'on',
            locked: true,
            revision: 1,
          },
          {
            key: definition.key,
            scopeType: 'project',
            scopeId: 'project',
            value: 'off',
            locked: false,
            revision: 1,
          },
        ],
        { organizationId: 'org', projectId: 'project', teamIds: [] }
      )
    ).toMatchObject({ value: 'on' })
  })
  it('keeps completeness checking opt-in at organization, team and project scopes', () => {
    const definition = PREFERENCE_CATALOG.find(
      (d) => d.key === 'planning.completenessCheck'
    )!
    expect(definition.default).toBe('off')
    expect(definition.scopes).toEqual(['organization', 'team', 'project'])
    expect(definition.enforced).toBe(true)
    expect(definition.agentVisible).toBe(true)
    for (const value of ['off', 'warn', 'block'])
      expect(definition.schema.safeParse(value).success).toBe(true)
    expect(definition.schema.safeParse('on').success).toBe(false)
  })
  it('writes plans into the repository during work by default', () => {
    const definition = PREFERENCE_CATALOG.find(
      (d) => d.key === 'planning.repoStorage'
    )!
    expect(definition.default).toBe('during-work')
  })
  it('defaults writing.style to concise, plans and briefs to detailed, and reports to structured', () => {
    const byKey = new Map(PREFERENCE_CATALOG.map((d) => [d.key, d]))
    expect(byKey.get('writing.style')?.default).toBe('concise')
    expect(byKey.get('plans.detailLevel')?.default).toBe('detailed')
    expect(byKey.get('briefs.detailLevel')?.default).toBe('detailed')
    expect(byKey.get('reports.style')?.default).toBe('structured')
  })
  it('keys are unique', () => {
    const keys = PREFERENCE_CATALOG.map((d) => d.key)
    const unique = new Set(keys)
    expect(unique.size).toBe(keys.length)
  })

  it('every default parses with its schema', () => {
    for (const def of PREFERENCE_CATALOG) {
      const parsed = def.schema.safeParse(def.default)
      expect(parsed.success, `default for ${def.key} failed validation`).toBe(
        true
      )
    }
  })

  it('every agentVisible definition has agentLabel and display, and display(default) returns a non-empty string', () => {
    for (const def of PREFERENCE_CATALOG) {
      if (def.agentVisible) {
        expect(def.agentLabel, `${def.key} missing agentLabel`).toBeDefined()
        expect(typeof def.agentLabel).toBe('string')
        expect(def.agentLabel!.length).toBeGreaterThan(0)
        expect(def.display, `${def.key} missing display`).toBeDefined()
        expect(typeof def.display).toBe('function')
        const displayed = def.display!(def.default)
        expect(typeof displayed).toBe('string')
        expect(displayed.length).toBeGreaterThan(0)
      }
    }
  })

  it('keys equal the exact ordered list', () => {
    const expected = [
      ...Object.values(PROJECTS_MODULES).map((module) => moduleSetupPreferenceKey(module.key)),
      HOME_DESTINATION_KEY,
      'issues.favoriteIds',
      'updates.weekly-digest',
      'planning.ganttHolidays',
      'views.personal',
      'docs.depth',
      'calendar.personalDisplay',
      'appearance.interfaceFontSize',
      'interaction.personalControls',
      'docs.gate',
      'appearance.personalTheme',
      'docs.approval',
      'docs.stoppedKinds',
      'planning.enforceProjectDateBoundaries',
      'planning.completenessCheck',
      'planning.repoStorage',
      'planning.repoFolder',
      'planning.recordsIn876',
      'planning.phaseNumbering',
      'planning.useGoals',
      'planning.useCycles',
      'planning.useMilestones',
      'writing.style',
      'plans.detailLevel',
      'briefs.detailLevel',
      'briefs.requireGoal',
      'reports.style',
      'delegation.access.organization',
      'delegation.access.personal',
      'delegation.models.allowed',
      'delegation.models.denied',
      'delegation.briefSizeLimits',
      'delegation.maxDepth',
      'delegation.maxConcurrentWorkers',
      'delegation.autoFallback',
      'usage.tracking',
      'usage.caution',
      'usage.keepAlive.allowed',
      'usage.keepAlive.enabled',
      'usage.budget',
      'releases.requireStandardsCheck',
      'releases.readinessChecks',
      'releases.adoptionIssues',
      'releases.issueStateOnProduction',
      'releases.deployFreeze',
      'releases.requireChangesetOnExecution',
      'releases.notes.style',
      'releases.notes.locales',
      'releases.notes.approval',
      'releases.notes.genericStoreText',
      'releases.notes.lintMode',
      'liveView.include',
      'guidance.ruleSizeWarning',
      'agents.feature.codex-goals',
      'agents.feature.codex-goals.personal',
      'agents.feature.claude-workflow',
      'agents.feature.claude-workflow.personal',
      'agents.feature.claude-cloud-review',
      'agents.feature.claude-cloud-review.personal',
    ]
    expect(PREFERENCE_CATALOG.map((d) => d.key)).toEqual(expected)
  })

  it('only accepts a built-in destination or an opaque saved-view id', () => {
    expect(homeDestinationSchema.safeParse('saved:view_1').success).toBe(true)
    expect(homeDestinationSchema.safeParse('https://example.test').success).toBe(false)
    expect(homeDestinationSchema.safeParse('saved:../../outside').success).toBe(false)
    expect(PREFERENCE_CATALOG.find((definition) => definition.key === HOME_DESTINATION_KEY))
      .toMatchObject({ scopes: ['user'], default: 'home', agentVisible: false })
  })

  it('modelSelectorSchema rejects {}', () => {
    const parsed = modelSelectorSchema.safeParse({})
    expect(parsed.success).toBe(false)
  })

  it('planning.repoFolder rejects /abs and a/../b', () => {
    const repoFolderDef = PREFERENCE_CATALOG.find(
      (d) => d.key === 'planning.repoFolder'
    )
    expect(repoFolderDef).toBeDefined()
    expect(repoFolderDef!.schema.safeParse('/abs').success).toBe(false)
    expect(repoFolderDef!.schema.safeParse('a/../b').success).toBe(false)
    expect(repoFolderDef!.schema.safeParse('plans').success).toBe(true)
    expect(repoFolderDef!.schema.safeParse('deep/nested/plans').success).toBe(
      true
    )
  })

  it('no description, label or agentLabel contains trigger words', () => {
    const forbidden = ['ultra' + 'code', 'ultra' + 'think']
    for (const def of PREFERENCE_CATALOG) {
      for (const word of forbidden) {
        expect(def.description.toLowerCase()).not.toContain(word)
        expect(def.label.toLowerCase()).not.toContain(word)
        if (def.agentLabel) {
          expect(def.agentLabel.toLowerCase()).not.toContain(word)
        }
      }
    }
  })
})
