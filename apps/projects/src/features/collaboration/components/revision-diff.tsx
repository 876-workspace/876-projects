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
    return <p className="text-fg-muted text-[12.5px]">No block changes.</p>
  return (
    <div className="flex flex-col gap-2 text-[12.5px]">
      <p className="text-fg-muted text-[11.5px]">
        {diff.added.length} added · {diff.removed.length} removed ·{' '}
        {diff.moved.length} moved · {diff.changed.length} changed
      </p>
      <ul className="flex flex-col gap-1">
        {diff.added.map((entry) => (
          <li
            key={`added-${entry.id}`}
            className="bg-good-soft rounded px-2 py-1"
          >
            <span className="text-good font-medium">+ {entry.block.type}</span>{' '}
            <span className="text-fg-muted">{blockPreview(entry.block)}</span>
          </li>
        ))}
        {diff.removed.map((entry) => (
          <li
            key={`removed-${entry.id}`}
            className="bg-bad-soft rounded px-2 py-1"
          >
            <span className="text-bad font-medium">− {entry.block.type}</span>{' '}
            <span className="text-fg-muted">{blockPreview(entry.block)}</span>
          </li>
        ))}
        {diff.moved.map((entry) => (
          <li
            key={`moved-${entry.id}`}
            className="bg-info-soft rounded px-2 py-1"
          >
            <span className="text-info font-medium">→ moved</span>{' '}
            <span className="text-fg-muted">
              {entry.id} · position {entry.from + 1} → {entry.to + 1}
            </span>
          </li>
        ))}
        {diff.changed.map((entry) => (
          <li
            key={`changed-${entry.id}`}
            className="bg-warn-soft rounded px-2 py-1"
          >
            <span className="text-warn font-medium">~ {entry.after.type}</span>{' '}
            <span className="text-fg-muted">{blockPreview(entry.after)}</span>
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
    return <p className="text-fg-muted text-[12.5px]">No text changes.</p>
  return (
    <div className="flex flex-col gap-1 text-[12.5px]">
      {notice ? <p className="text-fg-muted text-[11.5px]">{notice}</p> : null}
      {diff.truncated ? (
        <p className="text-fg-muted text-[11.5px]">
          Bodies are too large for a line diff; showing a whole-body comparison.
        </p>
      ) : null}
      <div className="border-line max-h-96 overflow-y-auto rounded border font-mono text-[11.5px]">
        {diff.ops.map((op, index) => (
          <p
            key={`${op.op}-${index}`}
            className={
              op.op === 'added'
                ? 'bg-good-soft text-good px-2 py-0.5 whitespace-pre-wrap'
                : op.op === 'removed'
                  ? 'bg-bad-soft text-bad px-2 py-0.5 whitespace-pre-wrap'
                  : 'text-fg-muted px-2 py-0.5 whitespace-pre-wrap'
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
