'use client'

import type { NodeViewProps } from '@tiptap/core'
import { NodeViewContent, NodeViewWrapper } from '@tiptap/react'
import {
  createRichDocBlockId,
  isAllowedRichDocUrl,
  richDocToStaticHtml,
  type RichDoc,
  type RichDocRichText,
} from '@876/projects/richdoc'
import { useState } from 'react'

import { getEditReferenceHandler } from './tiptap/host.js'

import {
  collectPreviews,
  getBlockCard,
  readScalar,
  type RichdocField,
  type RichdocFieldKind,
  type RichdocRowList,
  writeScalar,
} from './tiptap/fields.js'

export function richtextToPlain(content: RichDocRichText): string {
  return content
    .map((node) => (node.type === 'mention' ? node.label : node.text))
    .join('')
}

function staticPreview(content: RichDocRichText): string {
  const doc: RichDoc = {
    schema: '876.richdoc',
    version: 1,
    blocks: [
      {
        id: 'blk_preview',
        type: 'paragraph',
        data: { content },
      },
    ],
  }
  return richDocToStaticHtml(doc)
}

function unixToLocal(value: number): string {
  const date = new Date(value * 1000)
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function localToUnix(value: string): number | undefined {
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? undefined : Math.floor(time / 1000)
}

export const inputClass =
  'border-input bg-background w-full rounded-md border px-2 py-1.5 text-sm'

export function FieldControl({
  id,
  kind,
  value,
  options,
  min,
  required,
  urlKind,
  onCommit,
}: {
  id: string
  kind: RichdocFieldKind
  value: string | number | undefined
  options?: ReadonlyArray<{ value: string; label: string }>
  min?: number
  required?: boolean
  urlKind?: 'link' | 'media'
  onCommit: (value: string | number | undefined) => void
}) {
  const [text, setText] = useState(
    kind === 'datetime' && typeof value === 'number'
      ? unixToLocal(value)
      : (value ?? '')
  )
  const [invalid, setInvalid] = useState(false)

  if (kind === 'enum') {
    return (
      <select
        id={id}
        className={inputClass}
        value={typeof value === 'string' ? value : ''}
        onChange={(event) => {
          setInvalid(false)
          onCommit(event.target.value || undefined)
        }}
      >
        {required ? null : <option value="">—</option>}
        {(options ?? []).map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }

  if (kind === 'number') {
    return (
      <>
        <input
          id={id}
          type="number"
          className={inputClass}
          min={min}
          value={text}
          aria-invalid={invalid}
          onChange={(event) => {
            setText(event.target.value)
            setInvalid(false)
          }}
          onBlur={() => {
            if (text === '') {
              onCommit(undefined)
              return
            }
            const parsed = Number(text)
            if (
              !Number.isInteger(parsed) ||
              parsed < (min ?? Number.NEGATIVE_INFINITY)
            ) {
              setInvalid(true)
              return
            }
            onCommit(parsed)
          }}
        />
        {invalid ? (
          <p role="alert" className="text-destructive text-xs">
            Enter a whole number{min !== undefined ? ` from ${min}` : ''}.
          </p>
        ) : null}
      </>
    )
  }

  if (kind === 'datetime') {
    return (
      <input
        id={id}
        type="datetime-local"
        className={inputClass}
        value={typeof text === 'string' ? text : ''}
        onChange={(event) => {
          setText(event.target.value)
          onCommit(
            event.target.value ? localToUnix(event.target.value) : undefined
          )
        }}
      />
    )
  }

  if (kind === 'url') {
    return (
      <>
        <input
          id={id}
          type="url"
          inputMode="url"
          className={inputClass}
          value={typeof text === 'string' ? text : ''}
          aria-invalid={invalid}
          onChange={(event) => {
            setText(event.target.value)
            setInvalid(false)
          }}
          onBlur={() => {
            const trimmed = String(text).trim()
            if (trimmed === '') {
              onCommit(undefined)
              return
            }
            if (!isAllowedRichDocUrl(trimmed, urlKind ?? 'link')) {
              setInvalid(true)
              return
            }
            onCommit(trimmed)
          }}
        />
        {invalid ? (
          <p role="alert" className="text-destructive text-xs">
            That URL is not allowed here.
          </p>
        ) : null}
      </>
    )
  }

  if (kind === 'textarea' || kind === 'code') {
    return (
      <textarea
        id={id}
        className={`${inputClass}${kind === 'code' ? 'font-mono text-[13px]' : ''}`}
        rows={kind === 'code' ? 5 : 2}
        value={typeof text === 'string' ? text : ''}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onCommit(String(text))}
      />
    )
  }

  return (
    <input
      id={id}
      type="text"
      className={inputClass}
      value={typeof text === 'string' ? text : ''}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => onCommit(String(text))}
    />
  )
}

export function LabeledField({
  id,
  label,
  required,
  children,
}: {
  id: string
  label: string
  required?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
        {required ? ' *' : ''}
      </label>
      {children}
    </div>
  )
}

/**
 * Richtext with marks renders exactly as stored. Text editing is an
 * explicit, disclosed action: saving replaces the fragment with plain text.
 */
export function EditableRichtext({
  id,
  label,
  content,
  onSave,
}: {
  id: string
  label: string
  content: RichDocRichText
  onSave: (content: RichDocRichText) => void
}) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  if (!editing) {
    return (
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium">{label}</span>
          <button
            type="button"
            className="text-muted-foreground text-xs underline"
            onClick={() => {
              setText(richtextToPlain(content))
              setEditing(true)
            }}
          >
            Edit text
          </button>
        </div>
        <div
          className="rd-preview rounded-md border p-2 text-sm"
          // Static renderer output is sanitized by construction.
          dangerouslySetInnerHTML={{ __html: staticPreview(content) }}
        />
      </div>
    )
  }
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-xs font-medium">
        {label}
      </label>
      <textarea
        id={id}
        className={inputClass}
        rows={2}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <p className="text-muted-foreground text-xs">
        Saving replaces formatting with plain text.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="rounded-md border px-2 py-1 text-xs"
          onClick={() => {
            onSave([{ type: 'text', text }])
            setEditing(false)
          }}
        >
          Save text
        </button>
        <button
          type="button"
          className="text-muted-foreground rounded-md border px-2 py-1 text-xs"
          onClick={() => setEditing(false)}
        >
          Cancel
        </button>
      </div>
    </div>
  )
}

function ScalarFields({
  scope,
  data,
  fields,
  onChange,
}: {
  scope: string
  data: Record<string, unknown>
  fields: RichdocField[]
  onChange: (next: Record<string, unknown>) => void
}) {
  return (
    <>
      {fields.map((field) => {
        const id = `${scope}-${field.path.join('-')}`
        return (
          <LabeledField
            key={field.path.join('.')}
            id={id}
            label={field.label}
            required={field.required}
          >
            <FieldControl
              id={id}
              kind={field.kind}
              value={readScalar(data, field.path)}
              options={field.options}
              min={field.min}
              required={field.required}
              urlKind={field.urlKind}
              onCommit={(value) =>
                onChange(
                  writeScalar(data, field.path, value, field.required ?? false)
                )
              }
            />
          </LabeledField>
        )
      })}
    </>
  )
}

function rowSkeleton(list: RichdocRowList): Record<string, unknown> {
  const [name] = list.path
  switch (name) {
    case 'items':
      return {
        id: createRichDocBlockId(),
        content: [{ type: 'text', text: 'New item' }],
        status: 'pending',
      }
    case 'entries':
      return { label: [{ type: 'text', text: 'New entry' }] }
    case 'steps':
      return { label: [{ type: 'text', text: 'New step' }] }
    case 'changes':
      return { kind: 'added', summary: [{ type: 'text', text: 'New change' }] }
    case 'annotations':
      return { label: 'New annotation' }
    case 'nodes':
      return { key: `node-${Date.now() % 100000}`, label: 'New node' }
    case 'flows':
      return { from: '', to: '' }
    default:
      return {}
  }
}

function RowLists({
  scope,
  data,
  lists,
  onChange,
}: {
  scope: string
  data: Record<string, unknown>
  lists: RichdocRowList[]
  onChange: (next: Record<string, unknown>) => void
}) {
  return (
    <>
      {lists.map((list) => {
        const rows = (
          Array.isArray(data[list.path[0] as string])
            ? (data[list.path[0] as string] as Record<string, unknown>[])
            : []
        ).filter((row) => typeof row === 'object' && row !== null)
        const setRows = (next: Record<string, unknown>[]) => {
          onChange({ ...data, [list.path[0] as string]: next })
        }
        return (
          <fieldset key={list.path.join('.')} className="space-y-2">
            <legend className="text-xs font-medium">{list.label}</legend>
            {rows.map((row, index) => (
              // Row identity is positional; reorder is a follow-up.
              <div
                key={typeof row.id === 'string' ? row.id : index}
                className="space-y-2 rounded-md border p-2"
              >
                {list.fields.map((field) => {
                  const id = `${scope}-${list.path.join('-')}-${index}-${field.path.join('-')}`
                  return (
                    <LabeledField
                      key={field.path.join('.')}
                      id={id}
                      label={field.label}
                      required={field.required}
                    >
                      <FieldControl
                        id={id}
                        kind={field.kind}
                        value={readScalar(row, field.path)}
                        options={field.options}
                        min={field.min}
                        required={field.required}
                        urlKind={field.urlKind}
                        onCommit={(value) => {
                          const next = rows.map((entry, entryIndex) =>
                            entryIndex === index
                              ? writeScalar(
                                  entry,
                                  field.path,
                                  value,
                                  field.required ?? false
                                )
                              : entry
                          )
                          setRows(next)
                        }}
                      />
                    </LabeledField>
                  )
                })}
                {rows.length > list.minRows ? (
                  <button
                    type="button"
                    className="text-muted-foreground text-xs underline"
                    onClick={() =>
                      setRows(
                        rows.filter((_, entryIndex) => entryIndex !== index)
                      )
                    }
                  >
                    Remove row
                  </button>
                ) : null}
              </div>
            ))}
            {rows.length < list.maxRows ? (
              <button
                type="button"
                className="rounded-md border px-2 py-1 text-xs"
                onClick={() => setRows([...rows, rowSkeleton(list)])}
              >
                {list.addLabel}
              </button>
            ) : null}
          </fieldset>
        )
      })}
    </>
  )
}

function CardShell({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <div
      contentEditable={false}
      className="rd-card space-y-3 rounded-lg border p-3"
    >
      <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {title}
      </p>
      {children}
    </div>
  )
}

function RichtextPreviews({
  scope,
  blockType,
  data,
  onSave,
}: {
  scope: string
  blockType: string
  data: Record<string, unknown>
  onSave: (path: string[], content: RichDocRichText) => void
}) {
  const previews = collectPreviews(blockType, data)
  if (previews.length === 0) return null
  return (
    <>
      {previews.map((preview, index) => (
        <EditableRichtext
          key={`${preview.label}-${index}`}
          id={`${scope}-preview-${index}`}
          label={preview.label}
          content={preview.content}
          onSave={(content) => {
            const path = previewPath(blockType, data, preview.label, index)
            if (path) onSave(path, content)
          }}
        />
      ))}
    </>
  )
}

/** Resolve a preview label back to its data path for explicit text saves. */
function previewPath(
  blockType: string,
  data: Record<string, unknown>,
  label: string,
  index: number
): string[] | null {
  switch (blockType) {
    case 'decision':
      return label === 'Title'
        ? ['title']
        : label === 'Content'
          ? ['content']
          : ['mitigation']
    case 'risk':
      return label === 'Title'
        ? ['title']
        : label === 'Content'
          ? ['content']
          : ['mitigation']
    case 'acceptance-criteria':
    case 'verification': {
      const rows = asRowArray(data.items)
      return rows && index < rows.length
        ? ['items', String(index), 'content']
        : null
    }
    case 'timeline':
      if (label === 'Title') return ['title']
      return ['entries', String(index - 1), 'label']
    case 'architecture':
      return label === 'Title' ? ['title'] : ['summary']
    case 'comparison': {
      // Title, then heading/items per column in collect order.
      if (label === 'Title') return ['title']
      const columns = asRowArray(data.columns) ?? []
      let cursor = 1
      for (let column = 0; column < columns.length; column += 1) {
        if (index === cursor) return ['columns', String(column), 'heading']
        cursor += 1
        const items = (columns[column]?.items as unknown[] | undefined) ?? []
        for (let item = 0; item < items.length; item += 1) {
          if (index === cursor)
            return ['columns', String(column), 'items', String(item)]
          cursor += 1
        }
      }
      return null
    }
    case 'before-after':
      return label === 'Title'
        ? ['title']
        : label === 'Before'
          ? ['before', 'content']
          : ['after', 'content']
    case 'implementation-sequence': {
      if (label === 'Title') return ['title']
      const steps = asRowArray(data.steps) ?? []
      let cursor = 1
      for (let step = 0; step < steps.length; step += 1) {
        if (index === cursor) return ['steps', String(step), 'label']
        cursor += 1
        if (steps[step]?.detail !== undefined) {
          if (index === cursor) return ['steps', String(step), 'detail']
          cursor += 1
        }
      }
      return null
    }
    case 'api-sample':
    case 'ui-mockup':
      return label === 'Title' ? ['title'] : ['description']
    case 'change-summary': {
      if (label === 'Title') return ['title']
      return ['changes', String(index - 1), 'summary']
    }
    case 'mermaid':
      return label === 'Title' ? ['title'] : ['description']
    case 'callout':
      return ['title']
    case 'table':
    case 'image':
      return ['caption']
    default:
      return null
  }
}

function asRowArray(value: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(value)) return null
  return value.filter(
    (entry): entry is Record<string, unknown> =>
      typeof entry === 'object' && entry !== null
  )
}

function setRichtext(
  data: Record<string, unknown>,
  path: string[],
  content: RichDocRichText
): Record<string, unknown> {
  const clone = JSON.parse(JSON.stringify(data)) as Record<string, unknown>
  let current: Record<string, unknown> = clone
  for (let depth = 0; depth < path.length - 1; depth += 1) {
    const key = path[depth] as string
    const next = current[key]
    if (Array.isArray(next)) {
      const rowIndex = Number(path[depth + 1])
      const row = next[rowIndex]
      if (typeof row !== 'object' || row === null) return clone
      current = row as Record<string, unknown>
      depth += 1
    } else if (typeof next === 'object' && next !== null) {
      current = next as Record<string, unknown>
    } else {
      return clone
    }
  }
  current[path[path.length - 1] as string] = content
  return clone
}

export function StructuredBlockView({ node, updateAttributes }: NodeViewProps) {
  const blockType = String(node.attrs.blockType ?? '')
  const card = getBlockCard(blockType)
  const data =
    typeof node.attrs.data === 'object' && node.attrs.data !== null
      ? (node.attrs.data as Record<string, unknown>)
      : {}
  if (blockType === 'exhibit') {
    const block = {
      id: 'blk_preview',
      type: 'exhibit',
      data,
    } as RichDoc['blocks'][number]
    const html = richDocToStaticHtml({
      schema: '876.richdoc',
      version: 1,
      blocks: [block],
    })
    return (
      <NodeViewWrapper className="rd-node">
        <div
          contentEditable={false}
          className="rd-reader rounded-lg border p-3"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </NodeViewWrapper>
    )
  }
  if (!card) {
    return (
      <NodeViewWrapper className="rd-node">
        <div contentEditable={false} className="rounded-lg border p-3 text-sm">
          Unsupported structured block “{blockType}”. Content is preserved.
        </div>
      </NodeViewWrapper>
    )
  }
  const scope = `rd-${blockType}`
  return (
    <NodeViewWrapper className="rd-node">
      <CardShell title={card.title}>
        <ScalarFields
          scope={scope}
          data={data}
          fields={card.fields}
          onChange={(next) => updateAttributes({ data: next })}
        />
        <RowLists
          scope={scope}
          data={data}
          lists={card.rows}
          onChange={(next) => updateAttributes({ data: next })}
        />
        <RichtextPreviews
          scope={scope}
          blockType={blockType}
          data={data}
          onSave={(path, content) =>
            updateAttributes({ data: setRichtext(data, path, content) })
          }
        />
        {card.note ? (
          <p className="text-muted-foreground text-xs">{card.note}</p>
        ) : null}
      </CardShell>
    </NodeViewWrapper>
  )
}

export function MermaidBlockView({
  node,
  editor,
  getPos,
  updateAttributes,
}: NodeViewProps) {
  const [text, setText] = useState(node.textContent)
  return (
    <NodeViewWrapper className="rd-node">
      <CardShell title="Mermaid diagram">
        <div className="space-y-1" contentEditable={false}>
          <label htmlFor="rd-mermaid-source" className="text-xs font-medium">
            Source
          </label>
          <textarea
            id="rd-mermaid-source"
            className={`${inputClass} font-mono text-[13px]`}
            rows={4}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={() => {
              const pos = getPos()
              if (typeof pos !== 'number') return
              const current = editor.state.doc.nodeAt(pos)
              if (!current || current.textContent === text) return
              editor.view.dispatch(
                editor.state.tr.insertText(
                  text,
                  pos + 1,
                  pos + current.nodeSize - 1
                )
              )
            }}
          />
          <p className="text-muted-foreground text-xs">
            Source edits apply when the field loses focus.
          </p>
        </div>
        <NodeViewContent className="hidden" />
        <RichtextPreviews
          scope="rd-mermaid"
          blockType="mermaid"
          data={{
            title: node.attrs.title,
            description: node.attrs.description,
          }}
          onSave={(path, content) => {
            const key = path[0] as string
            updateAttributes({ [key]: content })
          }}
        />
      </CardShell>
    </NodeViewWrapper>
  )
}

const TARGET_LABELS: Record<string, string> = {
  goal: 'Goal',
  issue: 'Issue',
  'software-entity': 'Software entity',
  run: 'Run',
}

function targetLabel(targetType: unknown): string {
  return typeof targetType === 'string'
    ? (TARGET_LABELS[targetType] ?? 'Reference')
    : 'Reference'
}

export function ReferenceBlockView({ node, editor, getPos }: NodeViewProps) {
  const onEdit = getEditReferenceHandler(editor)
  return (
    <NodeViewWrapper className="rd-node">
      <div
        contentEditable={false}
        className="rd-card flex items-center gap-3 rounded-lg border p-3"
      >
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            {targetLabel(node.attrs.targetType)}
          </p>
          <p className="truncate text-sm font-medium">
            {String(node.attrs.title || 'Untitled reference')}
          </p>
          {typeof node.attrs.summary === 'string' &&
          node.attrs.summary.length > 0 ? (
            <p className="text-muted-foreground truncate text-xs">
              {node.attrs.summary}
            </p>
          ) : null}
        </div>
        {typeof onEdit === 'function' ? (
          <button
            type="button"
            className="shrink-0 rounded-md border px-2 py-1 text-xs"
            onClick={() => {
              const pos = getPos()
              if (typeof pos === 'number') onEdit(pos)
            }}
          >
            Change
          </button>
        ) : null}
      </div>
    </NodeViewWrapper>
  )
}

const DEPENDENCY_LABELS: Record<string, string> = {
  blocks: 'Blocks',
  'blocked-by': 'Blocked by',
  'relates-to': 'Relates to',
}

export function DependencyBlockView({ node, updateAttributes }: NodeViewProps) {
  const kind =
    typeof node.attrs.kind === 'string' ? node.attrs.kind : 'relates-to'
  return (
    <NodeViewWrapper className="rd-node">
      <div className="rd-card space-y-2 rounded-lg border p-3">
        <div
          contentEditable={false}
          className="flex flex-wrap items-center gap-2"
        >
          <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            {DEPENDENCY_LABELS[kind] ?? 'Related'} ·{' '}
            {targetLabel(node.attrs.targetType)}
          </span>
          <select
            aria-label="Dependency kind"
            className="rounded-md border px-1 py-0.5 text-xs"
            value={kind}
            onChange={(event) => updateAttributes({ kind: event.target.value })}
          >
            <option value="blocks">Blocks</option>
            <option value="blocked-by">Blocked by</option>
            <option value="relates-to">Relates to</option>
          </select>
          <span className="text-sm font-medium">
            {String(node.attrs.fallbackTitle || 'Untitled dependency')}
          </span>
        </div>
        <NodeViewContent className="rd-dependency-note text-sm" />
      </div>
    </NodeViewWrapper>
  )
}

const CALLOUT_TONE_LABELS: Record<string, string> = {
  info: 'Info',
  success: 'Success',
  warning: 'Warning',
  danger: 'Danger',
  neutral: 'Neutral',
}

export function CalloutBlockView({ node, updateAttributes }: NodeViewProps) {
  const tone = typeof node.attrs.tone === 'string' ? node.attrs.tone : 'info'
  return (
    <NodeViewWrapper className="rd-node">
      <div className="rd-card rd-callout space-y-2 rounded-lg border p-3">
        <div contentEditable={false} className="flex items-center gap-2">
          <select
            aria-label="Callout tone"
            className="rounded-md border px-1 py-0.5 text-xs"
            value={tone}
            onChange={(event) => updateAttributes({ tone: event.target.value })}
          >
            {Object.entries(CALLOUT_TONE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <RichtextPreviews
          scope="rd-callout"
          blockType="callout"
          data={{ title: node.attrs.title }}
          onSave={(_path, content) => updateAttributes({ title: content })}
        />
        <NodeViewContent className="text-sm" />
      </div>
    </NodeViewWrapper>
  )
}

export function AssumptionBlockView({ node, updateAttributes }: NodeViewProps) {
  const kind =
    typeof node.attrs.kind === 'string' ? node.attrs.kind : 'assumption'
  const status =
    typeof node.attrs.status === 'string' ? node.attrs.status : 'open'
  return (
    <NodeViewWrapper className="rd-node">
      <div className="rd-card space-y-2 rounded-lg border p-3">
        <div
          contentEditable={false}
          className="flex flex-wrap items-center gap-2"
        >
          <select
            aria-label="Assumption kind"
            className="rounded-md border px-1 py-0.5 text-xs"
            value={kind}
            onChange={(event) => updateAttributes({ kind: event.target.value })}
          >
            <option value="assumption">Assumption</option>
            <option value="unknown">Unknown</option>
          </select>
          <select
            aria-label="Assumption status"
            className="rounded-md border px-1 py-0.5 text-xs"
            value={status}
            onChange={(event) =>
              updateAttributes({ status: event.target.value })
            }
          >
            <option value="open">Open</option>
            <option value="confirmed">Confirmed</option>
            <option value="invalidated">Invalidated</option>
          </select>
        </div>
        <NodeViewContent className="text-sm" />
      </div>
    </NodeViewWrapper>
  )
}
