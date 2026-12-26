/** Orchestrator-side secrets that must never reach a child environment. */
export const STRIPPED_ORCHESTRATOR_VARS = [
  'API_876_SECRET_KEY',
  'PROJECTS_INTERNAL_KEY',
] as const

export const OFFLINE_EXECUTION_ENV = 'PROJECTS_OFFLINE_EXECUTION_ID'

/** Child-scoped vars the launcher owns; stale values are never inherited. */
export const CHILD_SCOPED_VARS = [
  'PROJECTS_DELEGATION_TOKEN',
  'PROJECTS_EXECUTION_ID',
  OFFLINE_EXECUTION_ENV,
  'PROJECTS_PARENT_EXECUTION_ID',
  'PROJECTS_PARENT_SESSION',
  'PROJECTS_LAUNCHED_BY',
  'PROJECTS_RUN_ID',
  'PROJECTS_ISSUE_ID',
  'PROJECTS_BRIEF_ID',
  'PROJECTS_CALLER_EXECUTION_ID',
  'PROJECTS_WORKER_PROJECT_ID',
  'PROJECTS_WORKER_RUN_ID',
  'PROJECTS_WORKER_ISSUE_IDS',
  'PROJECTS_HARNESS_SESSION_ID',
  'PROJECTS_EXTERNAL_SESSION_ID',
  'PROJECTS_OBSERVER_ID',
  'PROJECTS_OBSERVER_CREDENTIAL',
  'PROJECTS_SCOPES',
  'CODEX_SESSION_ID',
  'CODEX_THREAD_ID',
  'PROJECTS_USAGE_TELEMETRY',
] as const

/**
 * Telemetry vars the launcher manages: never inherited from the
 * orchestrator environment (no silent endpoint/credential reuse), but
 * overridable via --env as a diagnostics escape hatch.
 */
export const MANAGED_TELEMETRY_VARS = [
  'OTEL_EXPORTER_OTLP_LOGS_ENDPOINT',
  'OTEL_EXPORTER_OTLP_TRACES_ENDPOINT',
  'OTEL_EXPORTER_OTLP_HEADERS',
  'OTEL_EXPORTER_OTLP_LOGS_HEADERS',
] as const

/**
 * Marks a session whose telemetry a launch switched on. What that session
 * starts inherits the mark, and must not take the setting for the person's own.
 */
export const USAGE_TELEMETRY_ENV = 'PROJECTS_USAGE_TELEMETRY'

/** An environment without the telemetry that an enclosing launch switched on. */
function withoutLaunchTelemetry(
  base: Record<string, string | undefined>
): Record<string, string | undefined> {
  if (!base[USAGE_TELEMETRY_ENV]) return base
  return Object.fromEntries(
    Object.entries(base).filter(
      ([key]) =>
        key !== 'CLAUDE_CODE_ENABLE_TELEMETRY' && !key.startsWith('OTEL_')
    )
  )
}

const RESERVED_CHILD_VARS = new Set<string>([
  ...CHILD_SCOPED_VARS,
  ...STRIPPED_ORCHESTRATOR_VARS,
])

export function buildChildEnv(
  base: Record<string, string | undefined>,
  injection: Record<string, string>,
  extra: Record<string, string> = {}
): { env: Record<string, string>; error: string | null } {
  for (const key of Object.keys(extra)) {
    if (RESERVED_CHILD_VARS.has(key))
      return { env: {}, error: `--env must not override reserved ${key}` }
  }
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(withoutLaunchTelemetry(base))) {
    if (value === undefined) continue
    if (
      (STRIPPED_ORCHESTRATOR_VARS as readonly string[]).includes(key) ||
      (CHILD_SCOPED_VARS as readonly string[]).includes(key) ||
      (MANAGED_TELEMETRY_VARS as readonly string[]).includes(key)
    )
      continue
    env[key] = value
  }
  return { env: { ...env, ...injection, ...extra }, error: null }
}

/**
 * The environment for a resumed harness session: the caller's own lineage
 * (PROJECTS_EXECUTION_ID, PROJECTS_PARENT_SESSION, …) is dropped so the
 * resumed session never claims the caller's execution or lands under the
 * caller, and its recorded parent (if any) is set instead.
 */
export function resumeEnv(
  base: Record<string, string | undefined>,
  parent: string | null | undefined
): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(withoutLaunchTelemetry(base)))
    if (value !== undefined && !RESERVED_CHILD_VARS.has(key)) env[key] = value
  if (parent) env.PROJECTS_PARENT_SESSION = parent
  return env
}
