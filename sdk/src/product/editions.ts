import type { RuntimeCapabilities } from '../delivery-capabilities.js'

export type EditionAvailability = 'shared' | 'community-only' | 'cloud-only'

export type EditionGate =
  | { kind: 'none'; note?: string }
  | { kind: 'module'; module: string }
  | {
      kind: 'capability'
      capability: Exclude<keyof RuntimeCapabilities, 'traceRetentionDays'>
    }
  | { kind: 'provider'; provider: string; value: string; note?: string }

export type EditionFeature = {
  key: string
  availability: EditionAvailability
  gate: EditionGate
  owner: string
  summary: string
}

/** Single source for edition placement (D18). Documented in the 876 Projects edition feature map. */
export const EDITION_FEATURES: readonly EditionFeature[] = [
  {
    key: 'work-tracking',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/issues',
    summary:
      'Projects, Issues, Teams, Goals, Cycles, Calendar, Initiatives, Triage, Custom Data.',
  },
  {
    key: 'delivery',
    availability: 'shared',
    gate: { kind: 'module', module: 'delivery' },
    owner: 'apps/api/src/modules/delivery',
    summary:
      'Plans, Runs, Briefs, Executions, Reports, Decisions, delegation and the agent daemon.',
  },
  {
    key: 'guidance',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/guidance',
    summary: 'Versioned server guidance with scopes, locks, canary and stable.',
  },
  {
    key: 'harness-guidance',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/guidance',
    summary:
      'Guidance targeted at a harness (harness-guide), including the Codex goal block.',
  },
  {
    key: 'preferences',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/preferences',
    summary: 'Typed organization, team, project and personal settings.',
  },
  {
    key: 'documentation',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary: 'Progressive Docs.',
  },
  {
    key: 'reports',
    availability: 'shared',
    gate: { kind: 'module', module: 'reports' },
    owner: 'apps/api/src/modules/reports',
    summary: 'Non-financial reports.',
  },
  {
    key: 'automation',
    availability: 'shared',
    gate: { kind: 'module', module: 'automation' },
    owner: 'apps/api/src/modules/automation',
    summary: 'Workflow automation and notifications.',
  },
  {
    key: 'integrations',
    availability: 'shared',
    gate: { kind: 'module', module: 'integrations' },
    owner: 'apps/api/src/modules/integration',
    summary: 'GitHub and other integrations.',
  },
  {
    key: 'local-resume',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'cli/src/daemon/resume.ts',
    summary:
      'eight76 resume from runtime-binding metadata on the same machine.',
  },
  {
    key: 'plan-documents',
    availability: 'shared',
    gate: { kind: 'module', module: 'delivery' },
    owner: 'apps/api/src/modules/plans',
    summary:
      'Runbook, guidance, research, verification and reference files of a planning folder, stored with the Plan and listed or read by path.',
  },
  {
    key: 'planning-completeness-check',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/plans',
    summary:
      'Optional check for missing sections in Plans and Briefs; off unless the planning.completenessCheck preference turns it on.',
  },
  {
    key: 'execution-rules',
    availability: 'shared',
    gate: { kind: 'module', module: 'delivery' },
    owner: 'apps/api/src/modules/delivery',
    summary:
      'Per-project rules for which providers, data treatments, harness families and reviewers may work on which paths.',
  },
  {
    key: 'cross-project-software-relations',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/software',
    summary:
      'Software relations to an entity in another Project of the same organization.',
  },
  {
    key: 'statistics-reference',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'Generated metric and analytics-report pages from a registry export (the docs.collect_reference workflow, generator statistics).',
  },
  {
    key: 'docs-why-panel',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'The Why it is this way panel: Decisions, background and changing Runs for an entity.',
  },
  {
    key: 'docs-catalog',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'The Docs hub: Projects, products and their doc sets, with a generated reference row.',
  },
  {
    key: 'docs-approval',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'Documentation review (publishing.requireReview in the documentation policy): written pages wait for a person with docs.maintain; off by default.',
  },
  {
    key: 'docs-depth-and-gate',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'The documentation policy (enforcement, scope and depth): how much documentation a change owes and whether missing documentation blocks completion.',
  },
  {
    key: 'docs-generators',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'Generated reference pages: OpenAPI, error catalog, TypeDoc, schema, statistics and the MCP tool registry.',
  },
  {
    key: 'docs-gaps',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'projects_read resource docs_gap and documentation Briefs: what an entity or Project still owes, computed from its pages.',
  },
  {
    key: 'docs-system-views',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'Generated views: System map, What changed, Undecided and Coverage.',
  },
  {
    key: 'mcp-tool-reference',
    availability: 'shared',
    gate: { kind: 'module', module: 'documentation' },
    owner: 'apps/api/src/modules/docs',
    summary:
      'The MCP tools doc set generated from the server registry (collector mcp-tools).',
  },
  {
    key: 'release-units',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/releases',
    summary:
      'Deployable software release units tied to a Project, repository, tag prefix and software entity.',
  },
  {
    key: 'releases',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/releases',
    summary:
      'Versioned releases (Release) with readiness checks, bill of materials, comparison and shipped feeds.',
  },
  {
    key: 'change-entries',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/releases',
    summary:
      'Change entries parsed from commits, PRs or changesets and linked to Releases.',
  },
  {
    key: 'deployments',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/releases',
    summary:
      'Environment deployments, pre-deploy checks, production promotion and rollback tracking.',
  },
  {
    key: 'release-notes',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/releases',
    summary:
      'Internal, customer and public release notes, approval, upgrade notes and opt-in public changelogs.',
  },
  {
    key: 'shared-rule-applicability',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/guidance',
    summary:
      'Targeted shared rules filtered by repository, language, framework, hosting and delivery metadata.',
  },
  {
    key: 'guidance-sync',
    availability: 'shared',
    gate: { kind: 'none' },
    owner: 'apps/api/src/modules/guidance',
    summary:
      'Local rule sync, diff, check, lock file (876-rules.lock) and standards compliance reporting.',
  },
  {
    key: 'model-guidance',
    availability: 'cloud-only',
    gate: { kind: 'capability', capability: 'modelGuidance' },
    owner: 'apps/api/src/modules/guidance',
    summary:
      'Guidance targeted at a model or model family (model-guide), managed in Console.',
  },
  {
    key: 'transcript-upload',
    availability: 'cloud-only',
    gate: { kind: 'capability', capability: 'transcriptUpload' },
    owner: 'apps/api/src/modules/agent-capture',
    summary: 'Uploading agent session transcripts.',
  },
  {
    key: 'remote-continue',
    availability: 'cloud-only',
    gate: { kind: 'capability', capability: 'remoteContinue' },
    owner: 'cli/src/daemon/command-channel.ts',
    summary:
      'Continuing a session from the web through the daemon command channel.',
  },
  {
    key: 'cloud-runners',
    availability: 'cloud-only',
    gate: { kind: 'capability', capability: 'cloudRunners' },
    owner: '876 monorepo',
    summary: 'Agents running on 876 infrastructure.',
  },
  {
    key: 'time-tracking',
    availability: 'cloud-only',
    gate: { kind: 'module', module: 'time-tracking' },
    owner:
      '876 monorepo (packages/projects-time); Community code still present until editions Phase 12',
    summary: 'Time entries and timesheets.',
  },
  {
    key: 'project-finance',
    availability: 'cloud-only',
    gate: { kind: 'module', module: 'project-finance' },
    owner:
      '876 monorepo (packages/projects-finance); Community code still present until editions Phase 12',
    summary: 'Budgets, rates, project billing, budget variance.',
  },
  {
    key: 'client-portal',
    availability: 'cloud-only',
    gate: { kind: 'module', module: 'client-portal' },
    owner:
      '876 monorepo (packages/projects-portal); Community code still present until editions Phase 12',
    summary: 'Client grants and the /portal surface.',
  },
  {
    key: 'console-administration',
    availability: 'cloud-only',
    gate: { kind: 'provider', provider: 'identity', value: '876' },
    owner: '876 monorepo (apps/console)',
    summary: 'Console app administration, including Server Guidance.',
  },
  {
    key: 'managed-provider-tokens',
    availability: 'cloud-only',
    gate: { kind: 'provider', provider: 'identity', value: '876' },
    owner: '876 monorepo',
    summary:
      '876-managed provider tokens for hosted deployments and integrations instead of local env credentials.',
  },
  {
    key: 'console-links',
    availability: 'cloud-only',
    gate: { kind: 'provider', provider: 'identity', value: '876' },
    owner: '876 monorepo (apps/console)',
    summary:
      'Console links from each app record to its Releases page in Projects Cloud.',
  },
  {
    key: 'labs',
    availability: 'cloud-only',
    gate: { kind: 'none', note: 'hosted guidanceSources entry' },
    owner: '876 monorepo',
    summary: 'Opt-in announcements through the guidance sources slot.',
  },
  {
    key: 'local-identity',
    availability: 'community-only',
    gate: { kind: 'provider', provider: 'identity', value: 'local' },
    owner: 'apps/api/src/providers/identity/local.ts',
    summary: 'Built-in users and sign-in for self-hosting.',
  },
  {
    key: 'oidc-sign-in',
    availability: 'community-only',
    gate: {
      kind: 'provider',
      provider: 'identity',
      value: 'local',
      note: 'with OIDC settings',
    },
    owner: 'apps/api/src/providers/identity/oidc.ts',
    summary: 'Sign-in through an external OpenID Connect provider.',
  },
  {
    key: 'disk-storage',
    availability: 'community-only',
    gate: { kind: 'provider', provider: 'storage', value: 'local' },
    owner: 'apps/api/src/providers/storage',
    summary: "File storage on the server's disk.",
  },
  {
    key: 'self-host-packaging',
    availability: 'community-only',
    gate: { kind: 'none' },
    owner: 'deploy/, PR #108',
    summary: 'Docker images and Compose stack.',
  },
]

/** The doc's gate column text for a gate. */
export function formatEditionGate(gate: EditionGate): string {
  switch (gate.kind) {
    case 'none':
      return gate.note ? `none (${gate.note})` : 'none'
    case 'module':
      return `module ${gate.module}`
    case 'capability':
      return `capability ${gate.capability}`
    case 'provider':
      return gate.note
        ? `provider ${gate.provider}=${gate.value} ${gate.note}`
        : `provider ${gate.provider}=${gate.value}`
  }
}
