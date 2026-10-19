import type {
  SoftwareEntityKind,
  SoftwareProfile,
} from '@876/projects/contracts'
import {
  normalizeRepositoryPath,
  softwareEntityKeySchema,
} from '@876/projects/contracts'

/**
 * M8 Live baseline: the durable Live concepts and the source that backs
 * them. `parentKey: null` on the root means "attach under the project's
 * application anchor at seed time". Binding locators are repository-root
 * paths into the 876 monorepo, verified against the tree by test.
 */
export type LiveEntitySeed = {
  key: string
  name: string
  kind: SoftwareEntityKind
  profile: SoftwareProfile
  summary: string
  parentKey: string | null
  bindings: Array<{ locator: string }>
}

export const LIVE_RUNTIME_ROOT_KEY = 'live-runtime'

export const LIVE_ENTITY_SEED: LiveEntitySeed[] = [
  {
    key: 'live-runtime',
    name: 'Live runtime',
    kind: 'subsystem',
    profile: 'service-runtime',
    summary:
      'Observed execution presence: native sessions, observers, admission, and Live delivery state.',
    parentKey: null,
    bindings: [
      { locator: 'apps/projects-api/src/modules/runtime' },
      { locator: 'apps/projects-api/src/modules/harness-sessions' },
    ],
  },
  {
    key: 'live-presence',
    name: 'Live presence',
    kind: 'feature',
    profile: 'product-feature',
    summary:
      'Leases, heartbeats, and presence states that prove an agent is live.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator: 'apps/projects-api/src/modules/delivery/delivery.presence.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/delivery/delivery.live-state.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/harness-sessions/harness-session.presence.ts',
      },
    ],
  },
  {
    key: 'live-admission',
    name: 'Live admission',
    kind: 'workflow',
    profile: 'service-runtime',
    summary:
      'Delegation-token attach and work admission that bind authorized work before the first event.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.admission.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/delivery/delivery.admission.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/delivery/delivery.attach.service.ts',
      },
    ],
  },
  {
    key: 'live-harness-sessions',
    name: 'Live harness sessions',
    kind: 'service',
    profile: 'service-runtime',
    summary:
      'Harness session lifecycle: create or resume, retrieve, complete, and presence diagnostics.',
    parentKey: 'live-runtime',
    bindings: [{ locator: 'apps/projects-api/src/modules/harness-sessions' }],
  },
  {
    key: 'live-process-observation',
    name: 'Live process observation',
    kind: 'worker',
    profile: 'worker-job',
    summary:
      'Runtime observers, event ingest, and native presence adapters that watch agent processes.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.observer.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.ingest.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.binding.service.ts',
      },
      { locator: 'apps/projects-mcp/src/presence-cli.ts' },
    ],
  },
  {
    key: 'live-recovery-repair',
    name: 'Live recovery and repair',
    kind: 'workflow',
    profile: 'service-runtime',
    summary:
      'Reconciliation, display states, and repair flows for degraded or lost telemetry.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.reconcile.service.ts',
      },
    ],
  },
  {
    key: 'live-tasks-progress',
    name: 'Live tasks and progress',
    kind: 'feature',
    profile: 'product-feature',
    summary:
      'Native checklist sync, attempt windows, and task rollups behind Live progress.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.rollup.service.ts',
      },
      { locator: 'apps/projects-api/src/modules/run-tasks' },
    ],
  },
  {
    key: 'live-execution-attempts',
    name: 'Live execution attempts',
    kind: 'feature',
    profile: 'product-feature',
    summary:
      'Execution attempts, turns, items, and the runtime timeline behind Live activity.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.timeline.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/delivery/delivery.execution-service.ts',
      },
    ],
  },
  {
    key: 'live-provenance',
    name: 'Live provenance',
    kind: 'feature',
    profile: 'generic',
    summary:
      'Evidence identity pinning and commit provenance checks with attestations.',
    parentKey: 'live-runtime',
    bindings: [
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.evidence.service.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.evidence.repository.ts',
      },
      {
        locator:
          'apps/projects-api/src/modules/runtime/runtime.provenance.controller.ts',
      },
    ],
  },
]

export function assertLiveEntitySeedValid(
  entities: LiveEntitySeed[] = LIVE_ENTITY_SEED
): void {
  const keys = new Set<string>()
  for (const entity of entities) {
    if (!softwareEntityKeySchema.safeParse(entity.key).success)
      throw new Error(`Live entity key "${entity.key}" is not a valid key.`)
    if (keys.has(entity.key))
      throw new Error(`Live entity key "${entity.key}" is listed twice.`)
    keys.add(entity.key)
    if (entity.bindings.length === 0)
      throw new Error(`Live entity "${entity.key}" has no source binding.`)
    for (const binding of entity.bindings) {
      try {
        normalizeRepositoryPath(binding.locator)
      } catch {
        throw new Error(
          `Live entity "${entity.key}" binds invalid path "${binding.locator}".`
        )
      }
    }
  }
  for (const entity of entities) {
    if (entity.parentKey !== null && !keys.has(entity.parentKey))
      throw new Error(
        `Live entity "${entity.key}" parents to unknown "${entity.parentKey}".`
      )
  }
}
