import type { Machine } from '@876/projects/contracts'

/** Only http(s) addresses become links; anything else is shown as text. */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? url.toString()
      : null
  } catch {
    return null
  }
}

/** The T3 environment address a machine reports, preferring the one a session names. */
export function t3EnvironmentUrl(
  machine: Pick<Machine, 't3LinkedEnvironments'> | undefined,
  hint?: string | null
): string | null {
  return (
    safeHttpUrl(hint) ??
    safeHttpUrl(
      machine?.t3LinkedEnvironments?.find((environment) => environment.url)?.url
    )
  )
}

/** Link to the T3 environment that hosts a thread, or the thread name when no address is known. */
export function T3ThreadLink({
  threadRef,
  href,
}: {
  threadRef: string | null | undefined
  href: string | null
}) {
  const label = 'T3 thread'
  if (!threadRef && !href) return null
  const title = threadRef ? `${label} ${threadRef}` : label
  return href ? (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      title={title}
      aria-label={`Open ${title}`}
      className="text-info focus-visible:outline-info rounded text-xs hover:underline focus-visible:outline-2"
    >
      {label}
    </a>
  ) : (
    <span title={title} className="text-fg-muted text-xs">
      {label} {threadRef}
    </span>
  )
}
