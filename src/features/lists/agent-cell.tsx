import { ModelName } from '@/ai/catalog/model-name'
import { HarnessMark } from '@/features/agents/presence/harness-mark'
import { resolveExecutionAttribution } from '@/features/delivery/lib/execution-attribution'

import { NONE } from './list-cells'

type Agent = {
  harness: string | null
  model: string | null
  effort?: string | null
  role: string | null
}

const attribution = ({ harness, model, effort = null, role }: Agent) =>
  resolveExecutionAttribution({
    harnessKey: harness,
    rawModelIdentifier: model,
    rawReasoningEffort: effort,
    role: (role ?? 'implementer') as 'implementer',
    modelKey: null,
    modelProviderKey: null,
    routeKey: null,
  })

/** The agent in words, such as "Claude Code · Sonnet 5"; null before one starts. */
export function agentLabel(agent: Agent | null): string | null {
  if (!agent || !(agent.harness || agent.model)) return null
  const { harness, model } = attribution(agent)
  return [agent.harness ? harness.name : null, agent.model ? model.name : null]
    .filter(Boolean)
    .join(' · ')
}

/** The agent that did the work: its harness by mark, its model by name. */
export function AgentCell({ agent }: { agent: Agent | null }) {
  if (!agent || !(agent.harness || agent.model)) return NONE
  const { harness, model, reasoningEffort } = attribution(agent)
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <HarnessMark iconKey={harness.iconKey} name={harness.name} />
      {agent.model ? (
        <ModelName
          modelKey={agent.model}
          name={model.name}
          iconKey={model.iconKey}
          effort={reasoningEffort}
          size={14}
        />
      ) : (
        <span className="truncate">{harness.name}</span>
      )}
    </span>
  )
}
