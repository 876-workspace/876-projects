import { normalizeRepositoryPath } from './software-path.js'

export interface SourceTarget {
  provider: 'github' | 'gitlab' | 'bitbucket' | 'generic-git'
  permalink: string | null
  branchUrl: string | null
  copyPath: string
}

/** Resolve only known repository providers. Never fetch or follow a supplied URL. */
export function resolveSourceTarget(input: {
  repositoryUrl: string | null
  providerKey: string | null
  defaultBranch: string | null
  path: string
  observedRevision: string | null
  startLine?: number | null
  endLine?: number | null
}): SourceTarget {
  const path = normalizeRepositoryPath(input.path)
  const fallback: SourceTarget = {
    provider: 'generic-git',
    permalink: null,
    branchUrl: null,
    copyPath: path,
  }
  if (!input.repositoryUrl) return fallback
  let url: URL
  try {
    url = new URL(input.repositoryUrl)
  } catch {
    return fallback
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return fallback
  const provider =
    input.providerKey?.toLowerCase() ??
    (url.hostname === 'github.com'
      ? 'github'
      : url.hostname === 'gitlab.com'
        ? 'gitlab'
        : url.hostname === 'bitbucket.org'
          ? 'bitbucket'
          : null)
  if (
    provider !== 'github' &&
    provider !== 'gitlab' &&
    provider !== 'bitbucket'
  )
    return fallback
  const expectedHost =
    provider === 'github'
      ? 'github.com'
      : provider === 'gitlab'
        ? 'gitlab.com'
        : 'bitbucket.org'
  if (url.hostname !== expectedHost) return fallback
  if (
    !/^\/[A-Za-z0-9._~%-]+(?:\/[A-Za-z0-9._~%-]+)+\/?(?:\.git)?$/.test(
      url.pathname
    )
  )
    return fallback
  const base = `${url.origin}${url.pathname.replace(/\.git\/?$/, '').replace(/\/$/, '')}`
  const encodedPath = path.split('/').map(encodeURIComponent).join('/')
  const encodeRevision = (revision: string) => encodeURIComponent(revision)
  const revision = input.observedRevision ?? input.defaultBranch
  if (!revision) return { ...fallback, provider }
  const segment =
    provider === 'gitlab'
      ? '/-/blob/'
      : provider === 'bitbucket'
        ? '/src/'
        : '/blob/'
  const line =
    input.startLine && Number.isInteger(input.startLine) && input.startLine > 0
      ? provider === 'bitbucket'
        ? `#lines-${input.startLine}${input.endLine ? `:${input.endLine}` : ''}`
        : provider === 'gitlab'
          ? `#L${input.startLine}${input.endLine ? `-${input.endLine}` : ''}`
          : `#L${input.startLine}${input.endLine ? `-L${input.endLine}` : ''}`
      : ''
  const makeUrl = (ref: string) =>
    `${base}${segment}${encodeRevision(ref)}/${encodedPath}`
  return {
    provider,
    permalink: input.observedRevision
      ? `${makeUrl(input.observedRevision)}${line}`
      : null,
    branchUrl: input.defaultBranch ? makeUrl(input.defaultBranch) : null,
    copyPath: path,
  }
}
