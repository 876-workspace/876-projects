import type {
  DependencyOrderPolicy,
  DependencyOrderPredecessor,
  DependencyOrderTransition,
  DependencyOrderWarning,
  IssueDependencySatisfiedWhen,
  IssueDependencyType,
} from '@876/projects/contracts'
import * as workStructure from '../work-structure/index.js'
import { dependencyReleased } from './issue-dependency-satisfaction.js'
import { listSatisfactionEvidence } from './issue-links.repository.js'

type Waits = DependencyOrderPredecessor['waitingFor']

/**
 * What each dependency type asks of the predecessor before the successor
 * makes a transition. Completing work implies it was started, so completion
 * also checks the start-side types.
 * - finish-to-start: the successor starts after the predecessor finishes.
 * - start-to-start: the successor starts after the predecessor starts.
 * - finish-to-finish: the successor finishes after the predecessor finishes.
 * - start-to-finish: the successor finishes after the predecessor starts.
 */
const WAITS_FOR: Record<
  DependencyOrderTransition,
  Partial<Record<IssueDependencyType, Waits>>
> = {
  start: { 'finish-to-start': 'finish', 'start-to-start': 'start' },
  complete: {
    'finish-to-start': 'finish',
    'start-to-start': 'start',
    'finish-to-finish': 'finish',
    'start-to-finish': 'start',
  },
}

/** The transition a status change makes, judged by workflow state categories. */
export function dependencyOrderTransition(
  fromCategory: string | null | undefined,
  toCategory: string | null | undefined
): DependencyOrderTransition | null {
  if (toCategory === 'started' && fromCategory !== 'started') return 'start'
  if (toCategory === 'completed' && fromCategory !== 'completed')
    return 'complete'
  return null
}

export type DependencyOrderEdge = {
  type: string
  satisfiedWhen: string
  predecessor: Pick<
    DependencyOrderPredecessor,
    'id' | 'identifier' | 'title' | 'status'
  >
  /** The predecessor has started (or finished, or was dropped). */
  started: boolean
  /** The predecessor satisfies the dependency's rule for finishing. */
  released: boolean
}

/** The open predecessors, grouped by type, or null when the order holds. */
export function dependencyOrderWarning(
  transition: DependencyOrderTransition,
  edges: DependencyOrderEdge[]
): DependencyOrderWarning | null {
  const predecessorsByType: DependencyOrderWarning['predecessorsByType'] = {}
  let open = false
  for (const edge of edges) {
    const type = edge.type as IssueDependencyType
    const waitingFor = WAITS_FOR[transition][type]
    if (!waitingFor) continue
    const met =
      waitingFor === 'start' ? edge.started || edge.released : edge.released
    if (met) continue
    open = true
    ;(predecessorsByType[type] ??= []).push({
      ...edge.predecessor,
      satisfiedWhen: edge.satisfiedWhen as IssueDependencySatisfiedWhen,
      waitingFor,
    })
  }
  return open ? { transition, predecessorsByType } : null
}

export type DependencyOrderChecks = {
  policy: DependencyOrderPolicy
  edges: Array<{
    type: string
    satisfiedWhen: string
    predecessor: DependencyOrderEdge['predecessor'] & { teamId: string | null }
  }>
}

const TERMINAL_STATUSES = new Set(['done', 'canceled'])

/** Resolves each predecessor's state and evidence, then judges the transition. */
export async function evaluateDependencyOrder(
  tenantId: string,
  transition: DependencyOrderTransition,
  edges: DependencyOrderChecks['edges']
): Promise<DependencyOrderWarning | null> {
  const states = await Promise.all(
    edges.map(async ({ predecessor }) => {
      const state = await workStructure.resolveWorkflowStateByKey(
        tenantId,
        predecessor.status,
        predecessor.teamId
      )
      const category =
        state?.category ??
        (TERMINAL_STATUSES.has(predecessor.status)
          ? predecessor.status === 'canceled'
            ? 'canceled'
            : 'completed'
          : null)
      return {
        canceled: category === 'canceled',
        completed: category === 'completed' || category === 'canceled',
        started:
          category === 'started' ||
          category === 'completed' ||
          category === 'canceled',
      }
    })
  )
  const evidenceIds = edges.flatMap((edge, index) =>
    edge.satisfiedWhen !== 'completed' && !states[index]!.canceled
      ? [edge.predecessor.id]
      : []
  )
  const evidence =
    evidenceIds.length === 0
      ? new Map()
      : await listSatisfactionEvidence(tenantId, [...new Set(evidenceIds)])
  return dependencyOrderWarning(
    transition,
    edges.map((edge, index) => {
      const state = states[index]!
      const { id, identifier, title, status } = edge.predecessor
      return {
        type: edge.type,
        satisfiedWhen: edge.satisfiedWhen,
        predecessor: { id, identifier, title, status },
        started: state.started,
        released: dependencyReleased(
          edge.satisfiedWhen,
          state,
          evidence.get(edge.predecessor.id)
        ),
      }
    })
  )
}
