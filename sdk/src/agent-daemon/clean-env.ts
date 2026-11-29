/**
 * Variables that belong to one agent session. A daemon started from inside a
 * session must not keep them: every worker it launches would inherit that
 * session's harness config directory, account token, or identity.
 *
 * `CLAUDE_CODE_*` and `PROJECTS_WORKER_*` are stripped by prefix except for the
 * explicit host deployment settings in `KEPT_CLAUDE_CODE_ENV_NAMES`, which name
 * no account or session. Known per-session and account-token `CLAUDE_CODE_*`
 * names are also listed here so systemd's `UnsetEnvironment=` drops them at
 * unit start.
 */
export const SESSION_ENV_NAMES = [
  'CLAUDECODE',
  'CLAUDE_CONFIG_DIR',
  'CLAUDE_SESSION_ID',
  'CLAUDE_ENV_FILE',
  'CLAUDE_CODE_OAUTH_TOKEN',
  'CLAUDE_CODE_SESSION_ID',
  'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_SSE_PORT',
  'CLAUDE_CODE_EXECPATH',
  'CLAUDE_CODE_MODEL',
  'CLAUDE_CODE_EFFORT',
  'CODEX_HOME',
  'CODEX_SESSION_ID',
  'CODEX_THREAD_ID',
  'GEMINI_CLI_HOME',
  'PROJECTS_DELEGATION_TOKEN',
  'PROJECTS_EXECUTION_ID',
  'PROJECTS_OFFLINE_EXECUTION_ID',
  'PROJECTS_PARENT_EXECUTION_ID',
  'PROJECTS_PARENT_SESSION',
  'PROJECTS_LAUNCHED_BY',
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

/**
 * Host deployment `CLAUDE_CODE_*` settings that name no account or session and
 * stay available to workers. Never add a token or per-session variable here.
 */
export const KEPT_CLAUDE_CODE_ENV_NAMES = [
  'CLAUDE_CODE_USE_VERTEX',
  'CLAUDE_CODE_USE_BEDROCK',
  'CLAUDE_CODE_USE_FOUNDRY',
  'CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC',
  'CLAUDE_CODE_GIT_BASH_PATH',
] as const

const SESSION_ENV_PREFIXES = ['CLAUDE_CODE_', 'PROJECTS_WORKER_'] as const

const SESSION_ENV_NAME_SET = new Set<string>(SESSION_ENV_NAMES)
const KEPT_CLAUDE_CODE_ENV_NAME_SET = new Set<string>(
  KEPT_CLAUDE_CODE_ENV_NAMES
)

/** The environment a daemon runs with: the caller's, minus its session variables. */
export function cleanDaemonEnv(
  env: Record<string, string | undefined>
): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(env).filter(([name]) => {
      if (SESSION_ENV_NAME_SET.has(name)) return false
      if (KEPT_CLAUDE_CODE_ENV_NAME_SET.has(name)) return true
      return !SESSION_ENV_PREFIXES.some((prefix) => name.startsWith(prefix))
    })
  )
}

/**
 * Removes the session variables from `env` itself, by name and by prefix.
 * systemd's `UnsetEnvironment=` takes names only, so the daemon finishes the job.
 */
export function dropSessionEnv(env: NodeJS.ProcessEnv): void {
  const cleaned = cleanDaemonEnv(env)
  for (const name of Object.keys(env)) if (!(name in cleaned)) delete env[name]
}
