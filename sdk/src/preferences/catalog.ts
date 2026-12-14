import { PROJECT_UPDATE_DIGEST_KEY } from '../types/status-update-feed.js'
import { PROJECTS_MODULES } from '../product/modules.js'
import { moduleSetupPreferenceKey } from '../module-setup.js'
import { z } from 'zod'
import { DOCS_UNIT_KINDS, type DocsUnitKind } from '../docs-templates.js'
import {
  AGENT_FEATURES,
  featurePersonalKey,
  featurePolicyKey,
} from '../agent-features.js'
import { CALENDAR_PREFERENCES_KEY, calendarPreferencesSchema, DEFAULT_CALENDAR_PREFERENCES } from './calendar.js'
import {
  INTERACTION_PREFERENCES_KEY,
  interactionPreferencesSchema,
  DEFAULT_INTERACTION_PREFERENCES,
} from './interaction.js'
import {
  PERSONAL_THEME_KEY,
  personalThemeSchema,
  DEFAULT_PERSONAL_THEME,
} from './personal-theme.js'
import { definePreference, type PreferenceDefinition } from './definitions.js'

import { VIEW_PREFERENCES_KEY, viewPreferenceMapSchema } from './view-preferences.js'

const words = (value: string) => value.replaceAll('-', ' ')
const onOff = (value: boolean) => (value ? 'on' : 'off')

export const modelSelectorSchema = z
  .strictObject({
    harness: z.string().trim().min(1).max(100).optional(),
    model: z.string().trim().min(1).max(200).optional(),
    family: z.string().trim().min(1).max(200).optional(),
  })
  .refine((s) => Boolean(s.harness || s.model || s.family), {
    message: 'Name a harness, model or family.',
  })
export type ModelSelector = z.infer<typeof modelSelectorSchema>

export function formatModelSelector(selector: ModelSelector): string {
  return [selector.harness, selector.family ?? selector.model]
    .filter(Boolean)
    .join('/')
}
const selectors = (list: readonly ModelSelector[]) =>
  list.length ? list.map(formatModelSelector).join(', ') : 'none'

export const releaseReadinessCheckSchema = z.enum([
  'changes',
  'issues',
  'verification',
  'findings',
  'docs',
  'standards',
  'notes',
  'migrations',
  'freeze',
])
export type ReleaseReadinessCheck = z.infer<typeof releaseReadinessCheckSchema>

export const deployFreezeSchema = z.strictObject({
  mode: z.enum(['off', 'warn', 'block']),
  until: z.number().int().positive().optional(),
  reason: z.string().trim().max(500).optional(),
})
export type DeployFreeze = z.infer<typeof deployFreezeSchema>

export const briefSizeSchema = z.enum(['small', 'medium', 'large'])
export type BriefSize = z.infer<typeof briefSizeSchema>

export const delegatedHarnessAccessSchema = z.enum(['standard', 'trusted'])
export type DelegatedHarnessAccess = z.infer<typeof delegatedHarnessAccessSchema>
export const DELEGATION_ACCESS_ORG_KEY = 'delegation.access.organization'
export const DELEGATION_ACCESS_PERSONAL_KEY = 'delegation.access.personal'

const detailLevel = z.enum(['adaptive', 'detailed', 'exhaustive'])
const workIntents = z.enum([
  'research',
  'planning',
  'implementation',
  'review',
  'verification',
  'documentation',
])
const repoFolder = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((v) => !v.startsWith('/') && !v.split('/').includes('..'), {
    message: 'Use a path inside the repository.',
  })

export const HOME_DESTINATION_KEY = 'navigation.homeDestination'
export const homeDestinationSchema = z.union([
  z.enum(['home', 'my-work', 'issues']),
  z.string().max(160).regex(/^saved:[a-zA-Z0-9][a-zA-Z0-9_-]*$/),
])

export const ISSUE_FAVORITES_KEY = 'issues.favoriteIds'
export const issueFavoriteIdsSchema = z.array(z.string().trim().min(1).max(120)).max(20)
export const INTERFACE_FONT_SIZE_KEY = 'appearance.interfaceFontSize'
export const interfaceFontSizeSchema = z.enum(['standard', 'large', 'extra-large'])
export type InterfaceFontSize = z.infer<typeof interfaceFontSizeSchema>
export const GANTT_HOLIDAYS_KEY = 'planning.ganttHolidays'

const isoHoliday = z.iso.date()
const splitHolidayDates = (text: string) =>
  text ? text.split(',').map((date) => date.trim()) : []

const ganttHolidayPreferenceSchema = z
  .string()
  .trim()
  .max(4200)
  .refine((text) => {
    const dates = splitHolidayDates(text)
    return (
      dates.length <= 366 &&
      dates.every((date) => isoHoliday.safeParse(date).success)
    )
  }, 'Enter up to 366 dates in YYYY-MM-DD format, separated by commas.')

export function ganttHolidayDates(value: unknown): string[] {
  const parsed = ganttHolidayPreferenceSchema.safeParse(value)
  return parsed.success
    ? [...new Set(splitHolidayDates(parsed.data))].sort()
    : []
}
export const PROJECT_DATE_BOUNDARIES_KEY = 'planning.enforceProjectDateBoundaries'

export const PREFERENCE_CATALOG: readonly PreferenceDefinition[] = [
  ...Object.values(PROJECTS_MODULES).map((module) =>
    definePreference({
      key: moduleSetupPreferenceKey(module.key),
      group: 'module-setup',
      label: module.label + ' setup reviewed',
      description: 'An organization admin confirmed reviewing this module’s setup steps.',
      scopes: ['organization'],
      schema: z.boolean(),
      default: false,
      enforced: false,
      agentVisible: false,
    })
  ),
  definePreference({
    key: HOME_DESTINATION_KEY,
    group: 'navigation',
    label: 'After sign-in',
    description: 'The first page to open after sign-in when there is no requested destination.',
    scopes: ['user'],
    schema: homeDestinationSchema,
    default: 'home',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: ISSUE_FAVORITES_KEY,
    group: 'planning',
    label: 'Favorite Issues',
    description: 'Private Issue shortcuts for this workspace.',
    scopes: ['user'],
    schema: issueFavoriteIdsSchema,
    default: [],
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: PROJECT_UPDATE_DIGEST_KEY,
    group: 'planning',
    label: 'Weekly followed project updates',
    description: 'Send one in-app digest for weeks with readable published updates from followed work.',
    scopes: ['user'],
    schema: z.boolean(),
    default: false,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: GANTT_HOLIDAYS_KEY,
    group: 'planning',
    label: 'Gantt holidays',
    description:
      'Dates shaded as holidays on the Gantt timeline. Enter YYYY-MM-DD dates separated by commas. This does not change planned dates or critical path.',
    scopes: ['organization', 'project'],
    schema: ganttHolidayPreferenceSchema,
    default: '',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: VIEW_PREFERENCES_KEY,
    group: 'live-view',
    label: 'Personal view preferences',
    description: 'Personal default views and favorites for this workspace.',
    scopes: ['user'],
    schema: viewPreferenceMapSchema,
    default: {},
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'docs.depth',
    group: 'docs',
    label: 'Documentation depth',
    description:
      'How much documentation agents must write when they change code. Basic: what each feature does. Standard: how it works and every interface. Extensive: enough to understand the software without reading its code.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['basic', 'standard', 'extensive']),
    default: 'standard',
    enforced: true,
    agentVisible: true,
    agentLabel: 'docs depth',
    display: words,
  }),
  definePreference({
    key: CALENDAR_PREFERENCES_KEY,
    group: 'planning',
    label: 'Calendar display',
    description: 'Personal calendar language, time zone, week start and date/time formats.',
    scopes: ['user'],
    schema: calendarPreferencesSchema,
    default: DEFAULT_CALENDAR_PREFERENCES,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: INTERFACE_FONT_SIZE_KEY,
    group: 'appearance',
    label: 'Interface font size',
    description: 'Adjust readability without changing what other people see.',
    scopes: ['user'],
    schema: interfaceFontSizeSchema,
    default: 'standard',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: INTERACTION_PREFERENCES_KEY,
    group: 'writing',
    label: 'Keyboard and comments',
    description:
      'Personal shortcut, comment send, link, and editor caret settings.',
    scopes: ['user'],
    schema: interactionPreferencesSchema,
    default: DEFAULT_INTERACTION_PREFERENCES,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'docs.gate',
    group: 'docs',
    label: 'Finish work without documentation',
    description:
      'Whether a Run can complete successfully while required documentation is missing. Off: never blocked; what is missing is still shown. Contracts: blocked while a public interface is undocumented. All: blocked while any required page is missing.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['off', 'contracts', 'all']),
    default: 'off',
    enforced: true,
    agentVisible: true,
    agentLabel: 'docs gate',
    display: words,
  }),
  definePreference({
    key: PERSONAL_THEME_KEY,
    group: 'planning',
    label: 'Color theme',
    description: 'A private color theme for this Projects workspace.',
    scopes: ['user'],
    schema: personalThemeSchema,
    default: DEFAULT_PERSONAL_THEME,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'docs.approval',
    group: 'docs',
    label: 'Approve documentation before readers see it',
    description:
      'Whether documentation written by agents waits for a person before readers see it. Off: a page is published and current as soon as it is written. On: new content waits in Maintain until someone who maintains Docs approves it; readers keep seeing the previous version.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['off', 'on']),
    default: 'off',
    enforced: true,
    agentVisible: true,
    agentLabel: 'docs approval',
    display: words,
  }),
  definePreference({
    key: 'docs.stoppedKinds',
    group: 'docs',
    label: 'Stopped documentation page kinds',
    description:
      'Documentation page kinds the owner chose to stop generating after nobody opened them. Existing pages are kept.',
    scopes: ['organization', 'team', 'project'],
    schema: z.array(z.enum(DOCS_UNIT_KINDS)).max(50),
    default: [] as DocsUnitKind[],
    enforced: true,
    agentVisible: true,
    agentLabel: 'stopped doc kinds',
    display: (kinds) => (kinds.length ? kinds.join(', ') : 'none'),
  }),
  definePreference({
    key: PROJECT_DATE_BOUNDARIES_KEY,
    group: 'planning',
    label: 'Enforce project dates for Issues',
    description: 'When on, new Issue dates, edited dates and dates on Issues moved into this project must be within the project dates. Missing boundaries and blank dates are allowed; existing dates are not rewritten.',
    scopes: ['project'],
    schema: z.boolean(),
    default: false,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'planning.completenessCheck',
    group: 'planning',
    label: 'Check plans and briefs for missing sections',
    description:
      'What happens when a plan or brief is missing a required section. Off: nothing is checked. Warn: the missing sections are listed and the record is saved. Block: the record is not saved until the sections exist.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['off', 'warn', 'block']),
    default: 'off',
    enforced: true,
    agentVisible: true,
    agentLabel: 'completeness check',
    display: words,
  }),
  definePreference({
    key: 'planning.repoStorage',
    group: 'planning',
    label: 'Plans in the repository',
    description:
      'Whether agents may write plans, briefs, decisions and reports into the repository. During work: agents write them on the work branch, upload them to 876, and remove them later in a separate pull request. Permanent: kept in the repository. Ask: agents ask first. Never: only in 876.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['ask', 'during-work', 'permanent', 'never']),
    default: 'during-work',
    enforced: true,
    agentVisible: true,
    agentLabel: 'plans in repo',
    display: words,
  }),
  definePreference({
    key: 'planning.repoFolder',
    group: 'planning',
    label: 'Planning folder',
    description:
      'Folder for planning files when they are kept in the repository. Each delivery gets its own subfolder.',
    scopes: ['organization', 'team', 'project'],
    schema: repoFolder,
    default: 'plans',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'planning.recordsIn876',
    group: 'planning',
    label: 'Plans and briefs in 876',
    description:
      'Whether agents record plans, briefs, decisions and reports in 876 Projects.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['always', 'when-reachable', 'never']),
    default: 'when-reachable',
    enforced: false,
    agentVisible: true,
    agentLabel: 'records in 876',
    display: words,
  }),
  definePreference({
    key: 'planning.phaseNumbering',
    group: 'planning',
    label: 'Phase numbering',
    description:
      'How planning files are numbered: 01, 02 (numeric) or A, B (alphabetic).',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['numeric', 'alphabetic']),
    default: 'numeric',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'planning.useGoals',
    group: 'planning',
    label: 'Use Goals',
    description: 'Whether agents group Issues under Goals in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: true,
    agentLabel: 'goals',
    display: onOff,
    requiresFeature: 'goals',
  }),
  definePreference({
    key: 'planning.useCycles',
    group: 'planning',
    label: 'Use Cycles',
    description: 'Whether agents schedule work into Cycles in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: true,
    agentLabel: 'cycles',
    display: onOff,
    requiresFeature: 'cycles',
  }),
  definePreference({
    key: 'planning.useMilestones',
    group: 'planning',
    label: 'Use milestones',
    description: 'Whether agents use milestones in this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: false,
    enforced: false,
    agentVisible: true,
    agentLabel: 'milestones',
    display: onOff,
  }),
  definePreference({
    key: 'writing.style',
    group: 'writing',
    label: 'Writing style',
    description:
      'How agents write titles, summaries, plans, briefs, reports and docs. Concise (default): plain, direct English for surface fields (titles, summaries, release notes) with detailed, non-repetitive engineering specs in Plans, Briefs and Reports. Model discretion: write naturally within the required structure. Detailed: fuller narrative context. Custom: follow the writing-style guidance.',
    scopes: ['organization', 'team', 'project', 'user'],
    schema: z.enum(['model-discretion', 'concise', 'detailed', 'custom']),
    default: 'concise',
    enforced: false,
    agentVisible: true,
    agentLabel: 'writing',
    display: words,
  }),
  definePreference({
    key: 'plans.detailLevel',
    group: 'writing',
    label: 'Plan detail',
    description:
      'How much detail plans carry. Detailed (default) captures the entire implementation: verified current evidence, architecture, contracts, decisions, phases, risks and verification.',
    scopes: ['organization', 'team', 'project'],
    schema: detailLevel,
    default: 'detailed',
    enforced: false,
    agentVisible: true,
    agentLabel: 'plans',
    display: words,
  }),
  definePreference({
    key: 'briefs.detailLevel',
    group: 'writing',
    label: 'Brief detail',
    description:
      'How much detail worker briefs carry. Detailed (default) gives code-level guidance: current code, target design, behaviour tables, patterns to copy, steps, tests and verification. Small briefs are always exhaustive.',
    scopes: ['organization', 'team', 'project'],
    schema: detailLevel,
    default: 'detailed',
    enforced: false,
    agentVisible: true,
    agentLabel: 'briefs',
    display: words,
  }),
  definePreference({
    key: 'briefs.requireGoal',
    group: 'writing',
    label: 'Briefs start with a one-sentence objective',
    description:
      'Every implementation brief starts with a one-sentence objective section.',
    scopes: ['organization', 'team', 'project'],
    schema: z.boolean(),
    default: true,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'reports.style',
    group: 'writing',
    label: 'Report structure',
    description:
      'Structured (default): use the canonical non-repetitive headings. Adaptive: the agent chooses headings; the required information must be present. Strict: use exactly the configured headings.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['adaptive', 'structured', 'strict']),
    default: 'structured',
    enforced: false,
    agentVisible: true,
    agentLabel: 'reports',
    display: words,
  }),
  definePreference({
    key: DELEGATION_ACCESS_ORG_KEY,
    group: 'delegation',
    label: 'Organization worker access',
    description: 'Standard uses the harness’s normal permission checks for managed workers. A personal setting cannot widen this ceiling.',
    scopes: ['organization'],
    schema: delegatedHarnessAccessSchema,
    default: 'trusted',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: DELEGATION_ACCESS_PERSONAL_KEY,
    group: 'delegation',
    label: 'My worker access',
    description: 'Use standard checks when your run delegates a worker. The organization can enforce standard access even when you prefer trusted.',
    scopes: ['user'],
    schema: delegatedHarnessAccessSchema,
    default: 'trusted',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.models.allowed',
    group: 'delegation',
    label: 'Models allowed',
    description:
      'Models that may work on this project. Empty means every model. A denied model is never used, even when allowed.',
    scopes: ['organization', 'team', 'project'],
    schema: z.array(modelSelectorSchema).max(50),
    default: [],
    enforced: true,
    agentVisible: true,
    agentLabel: 'models allowed',
    display: (list) => (list.length ? selectors(list) : 'all'),
  }),
  definePreference({
    key: 'delegation.models.denied',
    group: 'delegation',
    label: 'Models denied',
    description: 'Models that never work on this project.',
    scopes: ['organization', 'team', 'project'],
    schema: z.array(modelSelectorSchema).max(50),
    default: [],
    enforced: true,
    agentVisible: true,
    agentLabel: 'models denied',
    display: selectors,
  }),
  definePreference({
    key: 'delegation.briefSizeLimits',
    group: 'delegation',
    label: 'Largest brief per model',
    description:
      'The largest brief size each model may take. Models not listed take any size.',
    scopes: ['organization', 'team', 'project'],
    schema: z
      .array(
        z.strictObject({
          selector: modelSelectorSchema,
          maxSize: briefSizeSchema,
        })
      )
      .max(50),
    default: [{ selector: { family: 'gemini-3.8-flash' }, maxSize: 'small' }],
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.maxDepth',
    group: 'delegation',
    label: 'Delegation depth',
    description: 'How many levels of workers may delegate further.',
    scopes: ['organization', 'team', 'project'],
    schema: z.number().int().min(1).max(5),
    default: 2,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.maxConcurrentWorkers',
    group: 'delegation',
    label: 'Workers at once',
    description:
      'How many workers 876 runs at the same time for one orchestrator. Set it only to cap a machine or a budget; the default does not limit normal work.',
    scopes: ['organization', 'team', 'project'],
    schema: z.number().int().min(1).max(20),
    default: 20,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'delegation.autoFallback',
    group: 'delegation',
    label: 'Automatic fallback',
    description:
      'When a model route hits its quota during a delegation without an explicit target, try the next healthy route once, or never.',
    scopes: ['organization', 'team', 'project'],
    schema: z.enum(['once', 'never']),
    default: 'once',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.tracking',
    group: 'usage',
    label: 'Usage tracking',
    description:
      'Whether 876 reads token usage from agent session history. Off means no usage is recorded or shown.',
    scopes: ['organization', 'project', 'user'],
    schema: z.enum(['on', 'off']),
    default: 'on',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.caution',
    group: 'usage',
    label: 'Usage caution',
    description:
      'Careful: fewer parallel workers, cheaper routes first, no automatic fallback onto paid API routes.',
    scopes: ['organization', 'project', 'user'],
    schema: z.enum(['normal', 'careful']),
    default: 'normal',
    enforced: false,
    agentVisible: true,
    agentLabel: 'usage',
    display: words,
  }),
  definePreference({
    key: 'usage.keepAlive.allowed',
    group: 'usage',
    label: 'Allow usage window keep-alive',
    description:
      'Lets people in this organization turn on keep-alive for their own subscriptions. Off means no subscription is ever pinged.',
    scopes: ['organization'],
    schema: z.boolean(),
    default: false,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.keepAlive.enabled',
    group: 'usage',
    label: 'Keep usage windows running',
    description:
      'When a 5-hour usage window on one of your subscriptions ends, send one tiny message to start the next, so it is already running when you need it. Only works if your organization allows it.',
    scopes: ['user'],
    schema: z.boolean(),
    default: false,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'usage.budget',
    group: 'usage',
    label: 'Usage budget',
    description:
      'A monthly budget for estimated usage. Estimates use public model prices and are not a bill.',
    scopes: ['organization', 'team', 'project'],
    schema: z
      .strictObject({
        period: z.literal('month'),
        amount: z.number().positive(),
        currency: z.string().regex(/^[A-Z]{3}$/),
        warnAtPercent: z.array(z.number().int().min(1).max(100)).max(5),
        mode: z.enum(['warn', 'block-delegation']),
      })
      .nullable(),
    default: null,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.requireStandardsCheck',
    group: 'releases',
    // TODO(guidance): label and description for releases.requireStandardsCheck
    label: 'TODO(guidance): require shared-rules check label',
    description: 'TODO(guidance): require shared-rules check description',
    scopes: ['organization'],
    schema: z.boolean(),
    default: false,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.readinessChecks',
    group: 'releases',
    // TODO(guidance): label and description for releases.readinessChecks
    label: 'TODO(guidance): blocking readiness checks label',
    description: 'TODO(guidance): blocking readiness checks description',
    scopes: ['organization'],
    schema: z.array(releaseReadinessCheckSchema).max(9),
    default: [] as z.infer<typeof releaseReadinessCheckSchema>[],
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.adoptionIssues',
    group: 'releases',
    // TODO(guidance): label and description for releases.adoptionIssues
    label: 'TODO(guidance): adoption Issues label',
    description: 'TODO(guidance): adoption Issues description',
    scopes: ['organization'],
    schema: z.enum(['off', 'open']),
    default: 'off',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.issueStateOnProduction',
    group: 'releases',
    // TODO(guidance): label and description for releases.issueStateOnProduction
    label: 'TODO(guidance): Issue state on production label',
    description: 'TODO(guidance): Issue state on production description',
    scopes: ['project'],
    schema: z.string().trim().min(1).max(100).nullable(),
    default: null,
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.deployFreeze',
    group: 'releases',
    // TODO(guidance): label and description for releases.deployFreeze
    label: 'TODO(guidance): deploy freeze label',
    description: 'TODO(guidance): deploy freeze description',
    scopes: ['organization', 'project'],
    schema: deployFreezeSchema,
    default: { mode: 'off' } as z.infer<typeof deployFreezeSchema>,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.requireChangesetOnExecution',
    group: 'releases',
    // TODO(guidance): label and description for releases.requireChangesetOnExecution
    label: 'TODO(guidance): require changeset on execution label',
    description: 'TODO(guidance): require changeset on execution description',
    scopes: ['organization', 'project'],
    schema: z.boolean(),
    default: false,
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.notes.style',
    group: 'releases',
    // TODO(guidance): label and description for releases.notes.style
    label: 'TODO(guidance): release notes style label',
    description: 'TODO(guidance): release notes style description',
    scopes: ['organization', 'project'],
    schema: z.enum(['plain', 'detailed', 'technical']),
    default: 'plain',
    enforced: false,
    agentVisible: true,
    agentLabel: 'release notes style',
    display: (style) => String(style),
  }),
  definePreference({
    key: 'releases.notes.locales',
    group: 'releases',
    // TODO(guidance): label and description for releases.notes.locales
    label: 'TODO(guidance): release notes locales label',
    description: 'TODO(guidance): release notes locales description',
    scopes: ['organization', 'project'],
    schema: z.array(z.string().trim().min(1).max(32)).min(1).max(20),
    default: ['en'],
    enforced: false,
    agentVisible: true,
    agentLabel: 'release notes locales',
    display: (locales) => locales.join(', '),
  }),
  definePreference({
    key: 'releases.notes.approval',
    group: 'releases',
    // TODO(guidance): label and description for releases.notes.approval
    label: 'TODO(guidance): release notes approval label',
    description: 'TODO(guidance): release notes approval description',
    scopes: ['organization', 'project'],
    schema: z.enum(['none', 'public', 'all']),
    default: 'none',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.notes.genericStoreText',
    group: 'releases',
    // TODO(guidance): label and description for releases.notes.genericStoreText
    label: 'TODO(guidance): generic store text label',
    description: 'TODO(guidance): generic store text description',
    scopes: ['organization', 'project'],
    schema: z.string().trim().min(1).max(500),
    default: 'Bug fixes and improvements.',
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'releases.notes.lintMode',
    group: 'releases',
    // TODO(guidance): label and description for releases.notes.lintMode
    label: 'TODO(guidance): release notes lint mode label',
    description: 'TODO(guidance): release notes lint mode description',
    scopes: ['organization', 'project'],
    schema: z.enum(['off', 'warn', 'block']),
    default: 'warn',
    enforced: true,
    agentVisible: false,
  }),
  definePreference({
    key: 'liveView.include',
    group: 'live-view',
    label: 'Live view shows',
    description: 'Which kinds of agent sessions the live view shows.',
    scopes: ['organization', 'project', 'user'],
    schema: z.array(workIntents).min(1),
    default: [
      'research',
      'planning',
      'implementation',
      'review',
      'verification',
      'documentation',
    ],
    enforced: false,
    agentVisible: false,
  }),
  definePreference({
    key: 'guidance.ruleSizeWarning',
    group: 'guidance',
    label:
      'TODO(guidance): Rule size warning label for guidance.ruleSizeWarning',
    description:
      'TODO(guidance): Description for guidance.ruleSizeWarning preference (advisory line count threshold, default 400).',
    scopes: ['organization', 'team', 'project'],
    schema: z.number().int().min(1).max(100000),
    default: 400,
    enforced: false,
    agentVisible: false,
  }),
  ...AGENT_FEATURES.flatMap((feature) => [
    definePreference({
      key: featurePolicyKey(feature.key),
      group: 'delegation',
      label: feature.label,
      description: `${feature.description} Allow: agents may use it. Ask: agents ask first. Disable: agents never use it.`,
      scopes: ['organization', 'team', 'project'],
      schema: z.enum(['allow', 'ask', 'disable']),
      default: feature.defaultPolicy,
      enforced: true,
      agentVisible: true,
      agentLabel: feature.label.toLowerCase(),
      display: (value) => value,
    }),
    definePreference({
      key: featurePersonalKey(feature.key),
      group: 'delegation',
      label: `${feature.label} (personal)`,
      description: `Your own choice for ${feature.label}, within what your organization allows. Inherit: follow the organization.`,
      scopes: ['user'],
      schema: z.enum(['inherit', 'allow', 'ask', 'disable']),
      default: 'inherit',
      enforced: true,
      agentVisible: false,
    }),
  ]),
]

/** The typed preference catalog (plan §9.2). Lives here so definitions.ts does not import this file. */
export const preferenceDefinitions: readonly PreferenceDefinition[] =
  PREFERENCE_CATALOG

export function findPreferenceDefinition(
  key: string,
  definitions: readonly PreferenceDefinition[] = preferenceDefinitions
): PreferenceDefinition | undefined {
  return definitions.find((definition) => definition.key === key)
}
