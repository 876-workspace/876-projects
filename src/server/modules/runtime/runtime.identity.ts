const HARNESS_NATIVE_KEYS: Readonly<Record<string, string>> = {
  codex: 'codex-cli',
  claude: 'claude-code',
  muse: 'muse-code',
}

export function nativeHarnessKey(harnessKey: string): string {
  return HARNESS_NATIVE_KEYS[harnessKey] ?? harnessKey
}
