/**
 * M8 Live baseline: the first real Docs domain. Every section is authored
 * from the implementation cited in its evidence note, not from recalled
 * behavior. Pages link the durable Live entities from `./live-entities`.
 */
export type LiveDocSection = {
  sourceReferences?: string[]
  key: string
  title: string
  bodyMarkdown: string
}

export type LiveDocPage = {
  key: string
  title: string
  summary: string
  mode:
    | 'overview'
    | 'tutorial'
    | 'how-to'
    | 'reference'
    | 'explanation'
    | 'runbook'
    | 'architecture'
  audience: 'user' | 'developer' | 'operator' | 'administrator' | 'internal'
  entityKey: string | null
  parentKey: string | null
  navigationOrder: number
  sections: LiveDocSection[]
}

export function liveDocPageMetadataMatches(
  current: {
    title: string
    summary: string | null
    sourceReferences: string[]
    entityId: string | null
    mode: string
    audience: string
    parentPageId: string | null
    navigationOrder: number | null
  },
  expected: {
    title: string
    summary: string
    sourceReferences: string[]
    entityId: string | null
    mode: string
    audience: string
    parentPageId: string | null
    navigationOrder: number
  }
) {
  return (
    current.title === expected.title &&
    current.summary === expected.summary &&
    JSON.stringify(current.sourceReferences) ===
      JSON.stringify(expected.sourceReferences) &&
    current.entityId === expected.entityId &&
    current.mode === expected.mode &&
    current.audience === expected.audience &&
    current.parentPageId === expected.parentPageId &&
    current.navigationOrder === expected.navigationOrder
  )
}

export function liveDocSectionsMatch(
  current: {
    key: string
    title: string
    order: number
    bodyMarkdown: string | null
    contentFormat: string | null
  }[],
  expected: LiveDocSection[]
) {
  return expected.every((section, index) => {
    const row = current.find((candidate) => candidate.key === section.key)
    return (
      row !== undefined &&
      row.title === section.title &&
      row.order === index &&
      row.bodyMarkdown === section.bodyMarkdown &&
      row.contentFormat === 'markdown'
    )
  })
}

export function liveDocPageSyncStatus(
  currentPage: Parameters<typeof liveDocPageMetadataMatches>[0],
  expectedPage: Parameters<typeof liveDocPageMetadataMatches>[1],
  currentSections: Parameters<typeof liveDocSectionsMatch>[0],
  expectedSections: LiveDocSection[]
): 'unchanged' | 'metadata' | 'sections' {
  if (!liveDocSectionsMatch(currentSections, expectedSections))
    return 'sections'
  return liveDocPageMetadataMatches(currentPage, expectedPage)
    ? 'unchanged'
    : 'metadata'
}

export const LIVE_DOC_PAGES: LiveDocPage[] = [
  {
    key: 'docs-home',
    title: '876 Projects',
    summary:
      'Start with the product overview, core concepts, project structure, and permissions, then explore product, developer, and operations guides.',
    mode: 'overview',
    audience: 'user',
    entityKey: null,
    parentKey: null,
    navigationOrder: 1,
    sections: [
      {
        key: 'start-here',
        title: 'Start here',
        bodyMarkdown: [
          '876 Projects brings product planning, implementation, and delivery evidence into one project workspace. The project Overview shows the current project and its work. This Docs library describes product behavior and software concepts; Activity, Plans, Runs, Reports, and Change Tours record work as it happens.',
          '',
          'Begin with the Live overview for a concrete example of how Projects observes active work. Continue through its core concepts, project structure, and permissions before choosing product guides, developer references, or operations procedures for the task at hand.',
        ].join('\n'),
      },
      {
        key: 'where-to-go',
        title: 'Where to go next',
        bodyMarkdown: [
          '- **Overview:** use the project Overview tab for project status and current work.',
          '- **Core concepts:** read the Live overview and its explanation of observed presence, Plans, Runs, and execution evidence.',
          '- **Project structure:** open the Live Architecture page for the module map and event flow.',
          '- **Permissions:** open the Live Admission page for authority checks and access rules.',
          '- **Product, developer, and operations topics:** choose a category below; each category groups the published guides available to this project.',
        ].join('\n'),
      },
    ],
  },
  {
    key: 'live',
    title: 'Live',
    summary:
      'Observed agent presence: what Live proves, how it proves it, and where each behavior is documented.',
    mode: 'overview',
    audience: 'developer',
    entityKey: 'live-runtime',
    parentKey: null,
    navigationOrder: 1,
    sections: [
      {
        key: 'what-live-is',
        title: 'What Live is',
        bodyMarkdown: [
          'Live answers one question: is an agent actually working right now,',
          'and on what? Presence is observed, never inferred from Run status.',
          'A native presence adapter watches the agent process, a runtime',
          'observer holds a credentialed lease, and the API folds heartbeats',
          'and events into delivery scopes that Live View renders.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime',
          'apps/projects-api/src/modules/harness-sessions',
          'apps/projects-mcp/src/presence-cli.ts',
        ],
      },
      {
        key: 'docs-map',
        title: 'Where each behavior lives',
        bodyMarkdown: [
          '- Runtime presence covers leases, heartbeats, and presence states.',
          '- Admission covers delegation-token attach and work admission.',
          '- Harness sessions covers session lifecycle and presence diagnostics.',
          '- Process observation covers observers, ingest, and native adapters.',
          '- Recovery and repair covers reconciliation and degraded telemetry.',
          '- Tasks and progress covers checklist sync and rollups.',
          '- Execution attempts covers attempts, turns, and the timeline.',
          '- Runtime states lists every display state and reason code.',
          '- Provenance covers evidence identity and commit attestations.',
          '- Architecture maps the modules and the event flow.',
        ].join('\n'),
      },
    ],
  },
  {
    key: 'live-presence',
    title: 'Runtime presence',
    summary:
      'How leases, heartbeats, and TTLs prove an agent is live, and how Live View reads them.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-presence',
    parentKey: 'live',
    navigationOrder: 1,
    sections: [
      {
        key: 'leases-heartbeats',
        title: 'Leases and heartbeats',
        bodyMarkdown: [
          'An execution is live while a lease is observed for it: the native',
          'adapter holds the process, the observer credential stays valid, and',
          'heartbeats keep arriving. Heartbeats target a 25-second cadence',
          '(`PRESENCE_HEARTBEAT_TARGET_SECONDS`). Recency decays through fixed',
          'windows: recent executions stay live for 5 minutes',
          '(`RECENT_EXECUTION_TTL_SECONDS`), idle ones for 30 minutes',
          '(`IDLE_EXECUTION_TTL_SECONDS`), and the canonical live TTL is',
          '`LIVE_EXECUTION_TTL_SECONDS`. Past the windows the execution is',
          'quiet or stale, never silently live.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/delivery/delivery.presence.ts',
          'apps/projects-api/src/modules/delivery/delivery.live-state.ts',
        ],
      },
      {
        key: 'presence-states',
        title: 'How presence resolves',
        bodyMarkdown: [
          '`resolveExecutionPresence` folds the lease, heartbeat age, observer',
          'health, and native session state into one presence verdict with a',
          'basis (`lease`, `activity`) and an age. The two stale sibling',
          'sessions in a scope stay visible as quiet while exactly one lease',
          'carries the live bit. Diagnostics such as presence failures never',
          'move timestamps or leases; they only explain why proof stopped.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/delivery/delivery.presence.ts',
          'apps/projects-api/src/modules/harness-sessions/harness-session.presence.ts',
        ],
      },
      {
        key: 'reading-live',
        title: 'Reading Live scopes',
        bodyMarkdown: [
          'Clients read `delivery_live_scopes_list`: a read-only projection of',
          'active scopes with presence, task counts, executions, and recent',
          'events. `includeAttention` adds stale nonterminal work. The tool',
          'mutates nothing, so polling it can never disturb a lease.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-mcp/src/live-delivery-tools.ts',
          'apps/projects-api/src/modules/delivery/delivery.live-projection.ts',
        ],
      },
    ],
  },
  {
    key: 'live-admission',
    title: 'Admission',
    summary:
      'How delegation-token attach and work admission bind authorized work before the first event.',
    mode: 'how-to',
    audience: 'developer',
    entityKey: 'live-admission',
    parentKey: 'live',
    navigationOrder: 2,
    sections: [
      {
        key: 'attach-flow',
        title: 'Attach flow',
        bodyMarkdown: [
          '1. Mint a delegation token for the credentialed execution.',
          '2. Attach with the token, native session id, harness key, and host',
          '   identity; the server verifies the token and pins evidence',
          '   identity onto the binding.',
          '3. The server mints an observer credential and registers the',
          '   observer for the execution.',
          '4. Work admission binds the harness session and Issue before the',
          '   first native work event lands.',
          '',
          'A pinned host that changes is a different machine, not an update:',
          'the attach fails instead of migrating the binding.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/delivery/delivery.attach.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.admission.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.evidence.service.ts',
        ],
      },
      {
        key: 'admission-rules',
        title: 'Admission rules',
        bodyMarkdown: [
          'Admission derives a verdict from facts: the execution must exist',
          'and be nonterminal, the harness session must resolve, and the',
          'runtime binding must belong to the execution. Terminal executions',
          '(`completed`, `failed`, `canceled`, `quota-exhausted`, `killed`)',
          'never admit. Observer registration without an execution or Issue',
          'admission binds nothing and returns null rather than failing.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/delivery/delivery.admission.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.admission.service.ts',
        ],
      },
    ],
  },
  {
    key: 'live-harness-sessions',
    title: 'Harness sessions',
    summary:
      'Session lifecycle across harnesses: create or resume, retrieve, complete, and diagnose.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-harness-sessions',
    parentKey: 'live',
    navigationOrder: 3,
    sections: [
      {
        key: 'lifecycle',
        title: 'Session lifecycle',
        bodyMarkdown: [
          'A harness session is the durable handle for one native agent',
          'session: `createOrResumeSession` binds the external session id,',
          '`retrieveSession` reads it back, `recordWorkAdmission` attaches',
          'authorized work, and `completeSession` closes it. Sessions outlive',
          'individual tool calls, so resume-after-restart keeps one identity',
          'instead of minting duplicates.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/harness-sessions/harness-session.service.ts',
        ],
      },
      {
        key: 'presence-diagnostics',
        title: 'Presence diagnostics',
        bodyMarkdown: [
          '`beginPresence` mints a capability only for a privileged adapter',
          'linked to its execution, and `recordPresenceFailure` stores a',
          'machine-readable code when proof stops. Recording a failure never',
          'changes session status, activity timestamps, or leases: diagnostics',
          'explain the data, they are not the data.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/harness-sessions/harness-session.presence.ts',
        ],
      },
    ],
  },
  {
    key: 'live-process-observation',
    title: 'Process observation',
    summary:
      'Runtime observers, credentialed ingest, and the native presence adapters that watch agent processes.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-process-observation',
    parentKey: 'live',
    navigationOrder: 4,
    sections: [
      {
        key: 'observers',
        title: 'Observers and credentials',
        bodyMarkdown: [
          'Each live execution gets a runtime observer: registration binds the',
          'observer to the execution and issue, a minted credential scopes what',
          'the adapter may submit, and heartbeats refresh the lease. Observer',
          'health (`starting`, `healthy`, `blind`, `degraded`, `lost`,',
          '`stopped`, `unsupported`) is computed from credential state,',
          'heartbeat age, and capability resolution.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.observer.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.capabilities.ts',
          'packages/projects/src/runtime/display-state.ts',
        ],
      },
      {
        key: 'ingest',
        title: 'Event ingest',
        bodyMarkdown: [
          'Adapters submit runtime events (`POST /runtime/events`) or OTLP',
          'batches (`POST /runtime/otlp`) under transport auth. Ingest',
          'validates the observer credential, resolves the ingest binding,',
          'scrubs payloads to tier 0, refines tool kinds, folds the event',
          'into the live projection, and deduplicates replays so retries are',
          'safe. Turn-boundary kinds also advance the native session state.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.ingest.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.projection.service.ts',
          'apps/projects-api/src/modules/runtime/runtime.routes.ts',
        ],
      },
      {
        key: 'native-adapters',
        title: 'Native presence adapters',
        bodyMarkdown: [
          'The presence CLI (`876-projects-presence`) runs beside the agent:',
          '`--native-session codex|muse <session-log> <host-pid>` tails the',
          'harness session log and reports process liveness, while process',
          'presence supervises a child command directly. The adapter owns the',
          'lifecycle: when the agent process ends, the lease ends with it.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-mcp/src/presence-cli.ts',
          'apps/projects-mcp/src/capture/',
        ],
      },
    ],
  },
  {
    key: 'live-recovery-repair',
    title: 'Recovery and repair',
    summary:
      'What to do when telemetry degrades: reconcile, read the display state, and repair the binding.',
    mode: 'runbook',
    audience: 'operator',
    entityKey: 'live-recovery-repair',
    parentKey: 'live',
    navigationOrder: 5,
    sections: [
      {
        key: 'reconcile-first',
        title: 'Reconcile first',
        bodyMarkdown: [
          'Run runtime reconciliation (`POST /runtime/reconcile`) before',
          'touching anything. It re-reads runs, executions, sessions, and',
          'bindings, recomputes display state under the current policy, and',
          'claims the execution binding when the lease moved. Most',
          '`telemetry-degraded` states clear once fresh heartbeats arrive',
          'after a reconcile.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.reconcile.service.ts',
        ],
      },
      {
        key: 'read-the-state',
        title: 'Read the display state',
        bodyMarkdown: [
          'The display state names the failure precisely: `lease-live` means',
          'proof is fresh; `observer-degraded` means the adapter is behind;',
          '`telemetry-lost` and `unconfirmed-abandoned` mean proof stopped; and',
          '`quiet-stale` means the session is active without live proof. Each',
          'state carries a reason code plus the evidence (lease timestamp,',
          'last activity, session detail) that produced it. Repair the cause',
          'the evidence names: re-attach on `execution-session-mismatch`,',
          'restart the adapter on `observer-degraded`, never the reverse.',
        ].join('\n'),
        sourceReferences: ['packages/projects/src/runtime/display-state.ts'],
      },
    ],
  },
  {
    key: 'live-tasks-progress',
    title: 'Tasks and progress',
    summary:
      'How native checklists sync into durable tasks and how rollups summarize attempt windows.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-tasks-progress',
    parentKey: 'live',
    navigationOrder: 6,
    sections: [
      {
        key: 'checklist-sync',
        title: 'Native checklist sync',
        bodyMarkdown: [
          'Each harness mirrors its native todo list into durable run tasks',
          'under its own harness session, keyed by stable external task ids.',
          'Snapshots are idempotent and monotonic: replays converge instead',
          'of duplicating, and authoritative snapshots replace the mirrored',
          'list wholesale. Live progress reads the durable tasks, so every',
          'surface shows the same counts.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/run-tasks',
          'apps/projects-api/src/modules/delivery/delivery.live-projection.ts',
        ],
      },
      {
        key: 'rollups',
        title: 'Task rollups',
        bodyMarkdown: [
          'Rollups collapse execution attempts into per-task windows with a',
          'start, end, and owning execution (`GET',
          '`/runtime/runs/:runId/task-rollups`). They answer "what did this',
          'run actually attempt, and when" without replaying the event log.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.rollup.service.ts',
        ],
      },
    ],
  },
  {
    key: 'live-execution-attempts',
    title: 'Execution attempts',
    summary:
      'Execution records, attempt windows, and the runtime timeline behind Live activity.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-execution-attempts',
    parentKey: 'live',
    navigationOrder: 7,
    sections: [
      {
        key: 'attempts',
        title: 'Attempts and turns',
        bodyMarkdown: [
          'An execution records every attempt it makes: tool calls with rows,',
          'turn boundaries, and semantic items. The runtime timeline merges',
          'turns, items, and semantic entries with execution reports and',
          'checks into one ordered view, so activity, cost, and verification',
          'stay attributable to the attempt that produced them.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.timeline.service.ts',
          'apps/projects-api/src/modules/delivery/delivery.execution-service.ts',
        ],
      },
    ],
  },
  {
    key: 'live-runtime-states',
    title: 'Runtime states and reason codes',
    summary:
      'Every execution display state, observer health, native session state, and reason code.',
    mode: 'reference',
    audience: 'developer',
    entityKey: 'live-runtime',
    parentKey: 'live',
    navigationOrder: 8,
    sections: [
      {
        key: 'display-states',
        title: 'Execution display states',
        bodyMarkdown: [
          'Computed by `computeExecutionDisplayState` under the display-state',
          'policy (`DEFAULT_DISPLAY_STATE_POLICY`):',
          '',
          '| State | Meaning |',
          '| --- | --- |',
          '| `working` | Fresh lease proof; the agent is active now. |',
          '| `starting` | Session starting; proof not yet expected. |',
          '| `idle` | No recent activity within policy windows. |',
          '| `quiet` | Session active without live proof. |',
          '| `verifying` | Fresh approval, quota, or verification activity. |',
          '| `needs-approval` | Blocked waiting on approval. |',
          '| `quota-exhausted` | Stopped on quota. |',
          '| `telemetry-blind` | Adapter connected but reporting nothing usable. |',
          '| `telemetry-degraded` | Adapter behind; proof is stale. |',
          '| `telemetry-lost` | Proof stopped; see reason code. |',
          '| `unconfirmed-abandoned` | Stopped long enough to look abandoned. |',
        ].join('\n'),
        sourceReferences: ['packages/projects/src/runtime/display-state.ts'],
      },
      {
        key: 'reason-codes',
        title: 'Reason codes',
        bodyMarkdown: [
          '| Code | Meaning |',
          '| --- | --- |',
          '| `lease-live` | A live lease was observed; carries the lease time. |',
          '| `observer-degraded` | Observer health degraded; restart the adapter. |',
          '| `no-activity-yet` | Nothing recorded; not an error. |',
          '| `quiet-stale` | Active session, stale proof. |',
          '| `signal-aged` | Proof aged out with no newer signal. |',
          '| `telemetry-lost` | Proof stopped inside the abandon window. |',
          '| `unconfirmed-abandoned` | Proof stopped past the abandon window. |',
          '| `execution-session-mismatch` | Binding belongs to another session; re-attach. |',
          '',
          'Admission reasons (`execution-session-mismatch`,',
          '`observer-degraded`) name the repair; display reason codes name the',
          'evidence.',
        ].join('\n'),
        sourceReferences: ['packages/projects/src/runtime/display-state.ts'],
      },
      {
        key: 'health-enums',
        title: 'Observer health and session states',
        bodyMarkdown: [
          'Observer health: `starting`, `healthy`, `blind`, `degraded`,',
          '`lost`, `stopped`, `unsupported`. Native session state: `starting`,',
          '`active`, `awaiting-input`, `idle`, `ended`, `unknown`. Session',
          'state advances on turn-boundary event kinds (`session.started`,',
          '`session.idle`, `session.ended`); anything else leaves it alone.',
        ].join('\n'),
        sourceReferences: [
          'packages/projects/src/runtime/display-state.ts',
          'apps/projects-api/src/modules/runtime/runtime.projection.service.ts',
        ],
      },
    ],
  },
  {
    key: 'live-provenance',
    title: 'Provenance',
    summary:
      'Evidence identity pinning and commit provenance checks with attestations.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-provenance',
    parentKey: 'live',
    navigationOrder: 9,
    sections: [
      {
        key: 'evidence-identity',
        title: 'Evidence identity',
        bodyMarkdown: [
          'Attach pins the supervisor-reported host and harness version onto',
          'the live binding. A pinned host that later reports differently is',
          'treated as a different machine, and admission evidence is derived',
          'fresh for every verdict rather than cached. Identity answers "which',
          'machine and harness produced this telemetry", not just "which',
          'session".',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.evidence.service.ts',
        ],
      },
      {
        key: 'commit-checks',
        title: 'Commit provenance checks',
        bodyMarkdown: [
          '`POST /runtime/provenance/check` verifies an admission segment for',
          'a commit, execution, and project; `GET',
          '`/runtime/provenance/attestations` reads the resulting harness',
          'certifications back. Provenance ties merged code to the live',
          'execution that produced it.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime/runtime.provenance.controller.ts',
          'apps/projects-api/src/modules/runtime/runtime.evidence.repository.ts',
        ],
      },
    ],
  },
  {
    key: 'live-architecture',
    title: 'Architecture',
    summary:
      'Module map and event flow for the Live runtime across the API, MCP, and adapters.',
    mode: 'architecture',
    audience: 'developer',
    entityKey: 'live-runtime',
    parentKey: 'live',
    navigationOrder: 10,
    sections: [
      {
        key: 'module-map',
        title: 'Module map',
        bodyMarkdown: [
          '- `modules/runtime`: observers, ingest, binding, projection,',
          '  reconcile, rollup, timeline, evidence, provenance, admission.',
          '- `modules/harness-sessions`: session lifecycle and presence',
          '  diagnostics.',
          '- `modules/delivery`: attach, admission verdicts, presence',
          '  resolution, live projections, executions, reports.',
          '- `modules/run-tasks`: durable task sync behind progress.',
          '- `packages/projects/src/runtime`: display-state policy, envelope,',
          '  projection derivation, content policy, tool kinds.',
          '- `apps/projects-mcp`: live delivery tools, presence CLI, native',
          '  and process presence adapters.',
        ].join('\n'),
      },
      {
        key: 'event-flow',
        title: 'Event flow',
        bodyMarkdown: [
          'Harness process',
          '  -> presence CLI adapter (credentialed lease + heartbeats)',
          '  -> `POST /runtime/events` or `/runtime/otlp` (validated, scrubbed,',
          '     deduplicated)',
          '  -> live projection (session state, activity, coverage)',
          '  -> delivery scopes (`delivery_live_scopes_list`)',
          '  -> Live View.',
          'Reconciliation re-derives display state from delivery truth on',
          'demand; rollups and the timeline serve history without replaying',
          'the raw event log.',
        ].join('\n'),
      },
    ],
  },
  {
    key: 'live-rules',
    title: 'Live Invariants and Admission Rules',
    summary:
      'Durable software rules governing agent admission, observed presence, and degraded repair operations.',
    mode: 'explanation',
    audience: 'developer',
    entityKey: 'live-runtime',
    parentKey: 'live',
    navigationOrder: 11,
    sections: [
      {
        key: 'admission-and-presence',
        title: 'Admission requires observed presence',
        bodyMarkdown: [
          'Admission requires observed presence. Registration alone does not establish',
          'presence: an agent session cannot claim active working state merely by registration.',
          'Active execution must be verified through continuous process observation or a valid',
          'presence lease. When observation drops, admission degrades deterministically.',
          '',
          'Repair operations remain permitted while admission is degraded, ensuring that an',
          'unadmitted or recovering worker can report terminal state without deadlock.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/runtime',
          'apps/projects-api/src/modules/harness-sessions',
        ],
      },
      {
        key: 'documentation-impact-obligations',
        title: 'Documentation obligations follow software changes',
        bodyMarkdown: [
          'Behavioral and contract changes require documentation obligations to be addressed.',
          'A Run cannot silently close with unaddressed obligations: each must be resolved by a',
          'published draft revision, a verified generated reference, or an explicit attestation',
          'at a named source revision by an authorized actor. Silence is not a resolution.',
        ].join('\n'),
        sourceReferences: [
          'apps/projects-api/src/modules/docs',
          'apps/projects-api/src/modules/delivery',
        ],
      },
    ],
  },
]
