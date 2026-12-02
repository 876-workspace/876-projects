/**
 * One identity for a git repository, whatever URL form a machine's `origin`
 * uses: `host/owner/repo`, lower-case, with no scheme, user, port, `.git` or
 * trailing slash. The CLI and the API share it so claims on the same
 * repository always compare equal.
 */
export function normalizeRepository(remote: string): string {
  let value = remote.trim()
  if (!value) return ''
  // scp-like `user@host:owner/repo` has no scheme; make it a path form.
  const scp = /^(?:[^@/\s]+@)?([^:/\s]+):(?!\/\/)(.+)$/.exec(value)
  if (scp && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value))
    value = `${scp[1]}/${scp[2]}`
  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
  value = value.replace(/^[^@/]*@/, '')
  const slash = value.indexOf('/')
  if (slash > 0) value = value.slice(0, slash).replace(/:\d*$/, '') + value.slice(slash)
  return value
    .replace(/\/+/g, '/')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase()
}
