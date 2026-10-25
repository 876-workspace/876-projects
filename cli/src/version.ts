declare const __AGENT_RUNTIME_VERSION__: string | undefined
declare const __AGENT_RUNTIME_COMMIT__: string | undefined

function injected(value: string | undefined): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/**
 * Build provenance for agent-facing procedures (P13). The bundler injects
 * the package version and source commit; unbundled runs (tests, tsx)
 * report explicit unknowns instead of guessing.
 */
export function agentRuntimeProvenance(): {
  name: string
  version: string
  commit: string
} {
  const version =
    typeof __AGENT_RUNTIME_VERSION__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_VERSION__
  const commit =
    typeof __AGENT_RUNTIME_COMMIT__ === 'undefined'
      ? undefined
      : __AGENT_RUNTIME_COMMIT__
  return {
    name: '@876/agent-runtime',
    version: injected(version) ?? 'dev',
    commit: injected(commit) ?? 'unknown',
  }
}
