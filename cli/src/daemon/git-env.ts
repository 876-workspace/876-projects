export const NON_INTERACTIVE_SSH_OPTIONS = [
  '-o',
  'BatchMode=yes',
  '-o',
  'ConnectTimeout=15',
] as const

/**
 * Returns a `GIT_SSH_COMMAND` string that prevents interactive SSH prompts
 * (passwords, passphrases, and unknown host-key confirmations). Respects a
 * caller-supplied `GIT_SSH_COMMAND` while ensuring `-o BatchMode=yes` is set.
 */
export function nonInteractiveSshCommand(existing?: string): string {
  const trimmed = existing?.trim()
  if (!trimmed) {
    return `ssh ${NON_INTERACTIVE_SSH_OPTIONS.join(' ')}`
  }
  if (/\bBatchMode\s*=\s*yes\b/i.test(trimmed)) {
    return trimmed
  }
  return `${trimmed} -o BatchMode=yes`
}

/**
 * Builds an environment for git/SSH operations that must never block waiting
 * for a TTY, password, passphrase, or host-key prompt.
 */
export function nonInteractiveGitEnv(
  base: Record<string, string | undefined> = process.env
): NodeJS.ProcessEnv {
  return {
    ...base,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: base.GIT_ASKPASS ?? '',
    SSH_ASKPASS_REQUIRE: 'never',
    GIT_SSH_COMMAND: nonInteractiveSshCommand(base.GIT_SSH_COMMAND),
  }
}
