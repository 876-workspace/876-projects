/**
 * Whether the command line asks for help. Arguments after `--` belong to the
 * command being run, such as a test runner's own `--help`. No imports, so the
 * process entry can check this before loading anything.
 */
export function wantsHelp(argv: readonly string[]): boolean {
  const end = argv.indexOf('--')
  return argv
    .slice(0, end < 0 ? argv.length : end)
    .some((arg) => arg === '--help' || arg === '-h')
}
