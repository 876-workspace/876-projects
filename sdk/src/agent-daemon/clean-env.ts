/**
 * Variables that belong to one agent session. A daemon started from inside a
 * session must not keep them: every worker it launches would inherit that
 * session's harness config directory and identity.
 */
export const SESSION_ENV_NAMES = [
  'CLAUDECODE',
  'CLAUDE_CONFIG_DIR',
  'CODEX_HOME',
  'CODEX_SESSION_ID',
  'CODEX_THREAD_ID',
  'GEMINI_CLI_HOME',
  'PROJECTS_DELEGATION_TOKEN',
  'PROJECTS_EXECUTION_ID',
  'PROJECTS_PARENT_EXECUTION_ID',
  'PROJECTS_PARENT_SESSION',
  'PROJECTS_RUN_ID',
  'PROJECTS_ISSUE_ID',
  'PROJECTS_BRIEF_ID',
  'PROJECTS_CALLER_EXECUTION_ID',
  'PROJECTS_HARNESS_SESSION_ID',
  'PROJECTS_EXTERNAL_SESSION_ID',
  'PROJECTS_OBSERVER_ID',
  'PROJECTS_OBSERVER_CREDENTIAL',
  'PROJECTS_SCOPES',
] as const

const SESSION_ENV_PREFIXES = ['CLAUDE_CODE_', 'PROJECTS_WORKER_']

/** The environment a daemon runs with: the caller's, minus its session variables. */
export function cleanDaemonEnv(
  env: Record<string, string | undefined>
): Record<string, string | undefined> {
  const names = new Set<string>(SESSION_ENV_NAMES)
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) =>
        !names.has(name) &&
        !SESSION_ENV_PREFIXES.some((prefix) => name.startsWith(prefix))
    )
  )
}
