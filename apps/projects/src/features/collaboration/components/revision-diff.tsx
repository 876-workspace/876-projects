import {
  diffMarkdownLines,
  diffRichDocs,
  richDocToPlainText,
  type RichDoc,
  type RichDocBlock,
} from '@876/projects/richdoc'
import { parseStoredRichDoc } from '@876/projects-ui/richdoc/format'

export interface DiffableBody {
  contentFormat: 'markdown' | 'richdoc'
  /** Service-owned Markdown projection; always present. */
  body: string
  content?: unknown
}

function blockPreview(block: RichDocBlock): string {
  const text = richDocToPlainText({
    schema: '876.richdoc',
    version: 1,
    blocks: [block],
  } as RichDoc)
  const single = text.replace(/\s+/g, ' ').trim()
  return single.length > 120 ? `${single.slice(0, 117)}…` : single
}

function BlockDiffView({ before, after }: { before: RichDoc; after: RichDoc }) {
  const diff = diffRichDocs(before, after)
  const total =
    diff.added.length +
    diff.removed.length +
    diff.moved.length +
    diff.changed.length
  if (total === 0)
    return <p className="text-muted-foreground text-sm">No block changes.</p>
  return (
    <div className="space-y-2 text-sm">
      <p className="text-muted-foreground text-xs">
        {diff.added.length} added · {diff.removed.length} removed ·{' '}
        {diff.moved.length} moved · {diff.changed.length} changed
      </p>
      <ul className="space-y-1">
        {diff.added.map((entry) => (
          <li
            key={`added-${entry.id}`}
            className="rounded bg-green-500/10 px-2 py-1"
          >
            <span className="font-medium text-green-700 dark:text-green-400">
              + {entry.block.type}
            </span>{' '}
            <span className="text-muted-foreground">
              {blockPreview(entry.block)}
            </span>
          </li>
        ))}
        {diff.removed.map((entry) => (
          <li
            key={`removed-${entry.id}`}
            className="rounded bg-red-500/10 px-2 py-1"
          >
            <span className="font-medium text-red-700 dark:text-red-400">
              − {entry.block.type}
            </span>{' '}
            <span className="text-muted-foreground">
              {blockPreview(entry.block)}
            </span>
          </li>
        ))}
        {diff.moved.map((entry) => (
          <li
            key={`moved-${entry.id}`}
            className="rounded bg-blue-500/10 px-2 py-1"
          >
            <span className="font-medium text-blue-700 dark:text-blue-400">
              → moved
            </span>{' '}
            <span className="text-muted-foreground">
              {entry.id} · position {entry.from + 1} → {entry.to + 1}
            </span>
          </li>
        ))}
        {diff.changed.map((entry) => (
          <li
            key={`changed-${entry.id}`}
            className="rounded bg-amber-500/10 px-2 py-1"
          >
            <span className="font-medium text-amber-700 dark:text-amber-400">
              ~ {entry.after.type}
            </span>{' '}
            <span className="text-muted-foreground">
              {blockPreview(entry.after)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function LineDiffView({
  beforeBody,
  afterBody,
  notice,
}: {
  beforeBody: string
  afterBody: string
  notice?: string
}) {
  const diff = diffMarkdownLines(beforeBody, afterBody)
  if (diff.added === 0 && diff.removed === 0)
    return <p className="text-muted-foreground text-sm">No text changes.</p>
  return (
    <div className="space-y-1 text-sm">
      {notice ? (
        <p className="text-muted-foreground text-xs">{notice}</p>
      ) : null}
      {diff.truncated ? (
        <p className="text-muted-foreground text-xs">
          Bodies are too large for a line diff; showing a whole-body comparison.
        </p>
      ) : null}
      <div className="max-h-96 overflow-y-auto rounded border font-mono text-xs">
        {diff.ops.map((op, index) => (
          <p
            key={`${op.op}-${index}`}
            className={
              op.op === 'added'
                ? 'bg-green-500/10 px-2 py-0.5 whitespace-pre-wrap text-green-800 dark:text-green-300'
                : op.op === 'removed'
                  ? 'bg-red-500/10 px-2 py-0.5 whitespace-pre-wrap text-red-800 dark:text-red-300'
                  : 'text-muted-foreground px-2 py-0.5 whitespace-pre-wrap'
            }
          >
            {op.op === 'added' ? '+ ' : op.op === 'removed' ? '− ' : '  '}
            {op.text}
          </p>
        ))}
      </div>
    </div>
  )
}

/**
 * Revision comparison: A2 block diff when both sides are valid rich
 * documents, line diff of the Markdown projections otherwise. Mixed
 * formats compare as Markdown with an explicit notice.
 */
export function RevisionDiff({
  before,
  after,
}: {
  before: DiffableBody
  after: DiffableBody
}) {
  const beforeDoc =
    before.contentFormat === 'richdoc'
      ? parseStoredRichDoc(before.content)
      : null
  const afterDoc =
    after.contentFormat === 'richdoc' ? parseStoredRichDoc(after.content) : null
  if (beforeDoc && afterDoc)
    return <BlockDiffView before={beforeDoc} after={afterDoc} />
  const mixed =
    before.contentFormat !== after.contentFormat ||
    (before.contentFormat === 'richdoc' && !beforeDoc) ||
    (after.contentFormat === 'richdoc' && !afterDoc)
  return (
    <LineDiffView
      beforeBody={before.body}
      afterBody={after.body}
      notice={mixed ? 'Compared as Markdown across formats.' : undefined}
    />
  )
}
