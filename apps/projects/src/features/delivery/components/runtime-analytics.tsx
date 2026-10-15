import type { ExecutionTimelineContract } from '@876/projects/contracts'

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  if (total < 60) return `${total}s`
  if (total < 3600) return `${Math.floor(total / 60)}m ${total % 60}s`
  return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m`
}

export function RuntimeAnalytics({
  timeline,
}: {
  timeline: ExecutionTimelineContract
}) {
  const items = timeline.entries.filter(
    (entry) => entry.entry === 'item'
  )
  if (items.length === 0) return null

  let toolMs = 0
  let modelMs = 0
  let failed = 0
  let tokensIn = 0
  let tokensOut = 0
  let cost = 0
  let hasUsage = false
  const byKind = new Map<string, number>()
  const files = new Set<string>()
  let longestGap = 0
  let previousEnd: number | null = null
  const sorted = [...items].sort((a, b) => {
    const at = a.entry === 'item' ? a.item.startedAt : 0
    const bt = b.entry === 'item' ? b.item.startedAt : 0
    return at - bt
  })
  for (const entry of sorted) {
    if (entry.entry !== 'item') continue
    const item = entry.item
    byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + 1)
    if (item.status === 'failed') failed += 1
    if (item.endedAt !== null && item.endedAt >= item.startedAt) {
      const duration = item.endedAt - item.startedAt
      if (item.kind === 'model_call') modelMs += duration
      else toolMs += duration
    }
    if (item.modelCall) {
      hasUsage = true
      tokensIn += item.modelCall.tokensIn ?? 0
      tokensOut += item.modelCall.tokensOut ?? 0
      cost += item.modelCall.costUsd ?? 0
    }
    const attrs = item.safeAttributes as Record<string, unknown>
    const paths = attrs.filePaths ?? attrs.file_paths
    if (Array.isArray(paths))
      for (const path of paths)
        if (typeof path === 'string' && path.length > 0) files.add(path)
    if (previousEnd !== null && item.startedAt > previousEnd)
      longestGap = Math.max(longestGap, item.startedAt - previousEnd)
    if (item.endedAt !== null)
      previousEnd =
        previousEnd === null
          ? item.endedAt
          : Math.max(previousEnd, item.endedAt)
  }

  const histogram = [...byKind.entries()].sort((a, b) => b[1] - a[1])

  return (
    <section aria-label="Runtime analytics" className="min-w-0">
      <h3 className="text-fg mb-2 text-sm font-semibold">Analytics</h3>
      <dl className="text-fg-muted grid grid-cols-2 gap-x-4 gap-y-2 text-xs @min-[30rem]:grid-cols-4">
        <div>
          <dt>Items</dt>
          <dd className="text-fg text-sm tabular-nums">{items.length}</dd>
        </div>
        <div>
          <dt>Failed</dt>
          <dd className="text-fg text-sm tabular-nums">{failed}</dd>
        </div>
        <div>
          <dt>Tool time</dt>
          <dd className="text-fg text-sm tabular-nums">
            {formatDuration(toolMs)}
          </dd>
        </div>
        <div>
          <dt>Model time</dt>
          <dd className="text-fg text-sm tabular-nums">
            {formatDuration(modelMs)}
          </dd>
        </div>
        <div>
          <dt>Tokens in/out</dt>
          <dd className="text-fg text-sm tabular-nums">
            {hasUsage ? `${tokensIn} / ${tokensOut}` : '—'}
          </dd>
        </div>
        <div>
          <dt>Cost</dt>
          <dd className="text-fg text-sm tabular-nums">
            {hasUsage ? `$${cost.toFixed(4)}` : '—'}
          </dd>
        </div>
        <div>
          <dt>Files touched</dt>
          <dd className="text-fg text-sm tabular-nums">{files.size}</dd>
        </div>
        <div>
          <dt>Longest gap</dt>
          <dd className="text-fg text-sm tabular-nums">
            {formatDuration(longestGap)}
          </dd>
        </div>
      </dl>
      <p className="text-fg-muted mt-2 text-xs">
        {histogram.map(([kind, count]) => `${kind} ${count}`).join(' · ')}
      </p>
    </section>
  )
}
