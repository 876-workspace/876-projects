/** Normalizes a Git remote URL to `<lower-host>/<path>` without protocol, credentials, or `.git` suffix. */
export function normalizeRemoteUrl(url: string): string {
  let value = url
    .trim()
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '')
  const ssh = /^[\w.-]+@([^:]+):(.+)$/.exec(value)
  if (ssh) value = `${ssh[1]}/${ssh[2]}`
  value = value.replace(/^[a-z+]+:\/\//i, '').replace(/^[^@/]+@/, '')
  const [host, ...rest] = value.split('/')
  return [host!.toLowerCase(), ...rest].join('/')
}
