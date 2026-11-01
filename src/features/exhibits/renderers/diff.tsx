import { codeDiffSchema } from '@876/projects/exhibits'
import { diffMarkdownLines } from '@876/projects/richdoc'

export default function DiffExhibit({ data }: { data: unknown }) {
  const diff = codeDiffSchema.parse(data)
  return (
    <div>
      <strong>{diff.file}</strong>
      <pre style={{ overflowX: 'auto' }} tabIndex={0}>
        {diffMarkdownLines(diff.before, diff.after).ops.map((op, i) => (
          <div key={i} data-diff={op.op}>
            {op.op === 'added' ? '+' : op.op === 'removed' ? '-' : ' '}{' '}
            {op.text}
          </div>
        ))}
      </pre>
    </div>
  )
}
