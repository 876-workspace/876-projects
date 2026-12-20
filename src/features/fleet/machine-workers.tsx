import type {
  ExecutionBoardRequest as ExecutionRequest,
  Machine,
} from '@876/projects/contracts'
import { FleetBadge } from './fleet-badge'
import { formatMb } from './fleet-model'
import { formatAge, REQUEST_STATE_LABEL } from './fleet-view-model'

const HOLDING = ['reserved', 'starting', 'running', 'recovering']

/** Workers the server placed on this machine, each with its Issue and the orchestrator that asked. */
export function MachineWorkers({
  machine,
  requests,
}: {
  machine: Machine
  requests: readonly ExecutionRequest[]
}) {
  const running = requests.filter((request) => HOLDING.includes(request.state))
  if (running.length === 0) return null
  return (
    <section aria-label={`Workers on ${machine.label}`} className="space-y-2">
      <h3 className="text-fg-muted text-xs font-medium">
        Running workers ({running.length})
      </h3>
      <ul className="divide-line divide-y">
        {running.map((request) => (
          <li
            key={request.id}
            data-testid="machine-worker"
            className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-2"
          >
            <span className="text-fg min-w-0 flex-1 truncate font-mono text-xs">
              {request.issueIdentifier ?? request.issueId}
            </span>
            <FleetBadge tone="info" live={request.state === 'running'}>
              {REQUEST_STATE_LABEL[request.state]}
            </FleetBadge>
            <p className="text-fg-muted w-full text-xs break-words">
              Orchestrator {request.orchestratorId}
              {request.harness ? ` · ${request.harness}` : ''}
              {request.model ? ` ${request.model}` : ''}
              {request.runtime ? ` · ${request.runtime}` : ''}
              {request.blockRef ? ` · ${request.blockRef}` : ''}
              {request.memoryMb ? ` · ${formatMb(request.memoryMb)}` : ''}
              {` · ${formatAge(request.ageSeconds)}`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
