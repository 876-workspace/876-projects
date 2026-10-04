import type {
  DevelopmentLink,
  ImplementationRun,
  Repository,
} from '@876/projects/contracts'

export function safeDevelopmentUrl(url: string | null) {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? parsed
      : null
  } catch {
    return null
  }
}
export function repositoryBranchUrl(
  repository: Repository,
  branch: string | null
) {
  const url = safeDevelopmentUrl(repository.url)
  if (
    repository.providerKey !== 'github' ||
    !branch ||
    !url ||
    url.hostname !== 'github.com'
  )
    return null
  const path = url.pathname.replace(/\.git$/, '').replace(/\/$/, '')
  if (!/^\/[^/]+\/[^/]+$/.test(path)) return null
  return `https://github.com${path}/tree/${encodeURIComponent(branch)}`
}
export function DeliveryDevelopmentBar({
  run,
  repositories,
  links,
}: {
  run: ImplementationRun
  repositories: readonly Repository[]
  links: readonly DevelopmentLink[]
}) {
  return (
    <div className="space-y-2 border-y py-3 text-sm">
      {repositories.map((repository) => {
        const url = safeDevelopmentUrl(repository.url)
        const branchUrl = repositoryBranchUrl(repository, run.workingBranch)
        return (
          <div
            key={repository.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-1"
          >
            <span className="text-muted-foreground text-xs">
              {repository.providerKey === 'github'
                ? 'GitHub'
                : (repository.providerKey ?? 'Repository')}
            </span>
            {url ? (
              <a
                href={url.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                {repository.name}
              </a>
            ) : (
              <span>{repository.name}</span>
            )}
            {run.workingBranch ? (
              <span className="font-mono text-xs break-all">
                {branchUrl ? (
                  <a
                    href={branchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                  >
                    {run.workingBranch}
                  </a>
                ) : (
                  run.workingBranch
                )}
                {run.baseBranch ? ` → ${run.baseBranch}` : ''}
              </span>
            ) : null}
          </div>
        )
      })}
      {!repositories.length && run.workingBranch ? (
        <p className="font-mono text-xs break-all">
          {run.workingBranch}
          {run.baseBranch ? ` → ${run.baseBranch}` : ''}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        {links.map((link) => {
          const url = safeDevelopmentUrl(link.url)
          return (
            <span key={link.id}>
              {url ? (
                <a
                  href={url.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {link.label ?? link.kind}
                </a>
              ) : (
                `${link.label ?? link.kind} · Link unavailable`
              )}
              {link.state ? (
                <span className="text-muted-foreground text-xs">
                  {' '}
                  · {link.state}
                </span>
              ) : null}
            </span>
          )
        })}
      </div>
      {!links.length ? (
        <p className="text-muted-foreground text-xs">
          No development evidence recorded.
        </p>
      ) : null}
    </div>
  )
}
