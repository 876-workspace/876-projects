# PROJ-388 issue page: Markdown rendering source

This is a source reference for the Markdown UI in the current issue-page working tree. It follows the issue page's Overview, Discussion, and Delivery tabs and includes the shared renderer, editor, and code-block component. Source excerpts are copied from the paths shown; surrounding data loading and unrelated markup are omitted where indicated.

## Render path in the issue page

`apps/projects/src/app/(app)/issues/[issueRef]/page.tsx` renders `IssueDetailData` inside the page shell. `IssueDetailData` chooses the active tab from the URL and composes the Markdown consumers:

- **Overview:** `IssueDetailBody` from `packages/projects-ui/src/issue-detail.tsx` renders `issue.description`.
- **Discussion:** `IssueCommentsLoader` loads comments and renders `IssueComments` from `packages/projects-ui/src/issue-comments.tsx`; each comment body uses `Markdown`. Creating and editing a comment uses `MarkdownEditor`.
- **Delivery:** `IssueImplementationData` from `apps/projects/src/app/(app)/issues/[issueRef]/_components/issue-implementation-data.tsx` renders implementation brief and report bodies.

Relevant tab composition from `apps/projects/src/app/(app)/issues/[issueRef]/_components/issue-detail-data.tsx`:

```tsx
{
  activeTab === 'overview' ? (
    <>
      <IssueDetailBody {...detailProps} />
      <Suspense fallback={<div className="876-card h-36 animate-pulse" />}>
        <IssueLinksData orgId={orgId} issueRef={issue.identifier} />
      </Suspense>
    </>
  ) : null
}
{
  activeTab === 'delivery' && canViewDelivery ? (
    <Suspense fallback={<div className="876-card h-52 animate-pulse" />}>
      <IssueImplementationData
        orgId={orgId}
        issueRef={issue.identifier}
        selectedRun={selectedRun}
      />
    </Suspense>
  ) : null
}
{
  activeTab === 'discussion' ? (
    <Suspense fallback={<div className="876-card h-52 animate-pulse" />}>
      <IssueCommentsLoader
        orgId={orgId}
        issueRef={issue.identifier}
        currentUserId={userId}
        canToggleClientVisibility={canToggleVisibility}
        initialComments={
          commentsResult.error ? undefined : (commentsResult.data?.data ?? [])
        }
      />
    </Suspense>
  ) : null
}
```

## Shared Markdown renderer

Source: `packages/ui/src/components/markdown.tsx` (`@876/ui/markdown`). This component owns the Markdown parsing, typography classes, safe link handling, table overflow wrapper, syntax highlighting, and custom code-block rendering.

```tsx
import MarkdownRenderer from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'

import { MarkdownCodeBlock } from './markdown-code-block'
import { cn } from '../lib/utils'

type MarkdownProps = { content: string; className?: string }

const markdownTypography =
  '876-markdown text-foreground/90 text-[0.9375rem] leading-7 [&_a]:text-info [&_a]:underline [&_a]:underline-offset-2 [&_blockquote]:border-border [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground [&_blockquote]:border-info/50 [&_code]:rounded [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_h1]:mt-6 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_h4]:mt-3 [&_h4]:text-[0.9375rem] [&_h4]:font-semibold [&_hr]:my-4 [&_hr]:border-border [&_li]:my-0.5 [&_li:has(input[type=checkbox])]:list-none [&_li:has(input[type=checkbox])]:-ml-5 [&_li:has(input[type=checkbox])]:flex [&_li:has(input[type=checkbox])]:items-start [&_li:has(input[type=checkbox]:checked)]:text-muted-foreground [&_li_input[type=checkbox]]:mt-2 [&_li_input[type=checkbox]]:mr-2 [&_ol]:my-3 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:my-3 [&_pre]:bg-transparent [&_pre]:p-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_pre_code]:text-inherit [&_pre_code]:text-[0.8125rem] [&_pre_code]:leading-6 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:bg-muted/60 [&_th]:text-left [&_th]:font-medium [&_tr:nth-child(even)]:bg-muted/30 [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_strong]:text-foreground [&_strong]:font-semibold [&_th]:p-2 [&_ul]:my-3 [&_ul]:list-disc [&_ul]:pl-5'

function safeUrl(url: string): string {
  try {
    const protocol = new URL(url, 'https://876.local').protocol
    return ['http:', 'https:', 'mailto:'].includes(protocol) ? url : ''
  } catch {
    return ''
  }
}

export function Markdown({ content, className }: MarkdownProps) {
  return (
    <div className={cn(markdownTypography, className)}>
      <MarkdownRenderer
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          [rehypeHighlight, { detect: true, ignoreMissing: true }],
        ]}
        urlTransform={safeUrl}
        components={{
          pre: MarkdownCodeBlock,
          table: ({ children, ...props }) => (
            <div className="-mx-4 my-3 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table {...props}>{children}</table>
            </div>
          ),
        }}
      >
        {content}
      </MarkdownRenderer>
    </div>
  )
}
```

### Markdown code block

Source: `packages/ui/src/components/markdown-code-block.tsx`. `Markdown` supplies this component as the `pre` renderer. It detects the highlighted language, provides a copy button, and reports clipboard failure inline.

```tsx
'use client'

import {
  Children,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
  useEffect,
  useState,
} from 'react'

import { Button } from './button'

type CodeElementProps = {
  children?: ReactNode
  className?: string
}

type MarkdownCodeBlockProps = ComponentProps<'pre'> & { node?: unknown }

function isCodeElement(
  node: ReactNode
): node is ReactElement<CodeElementProps> {
  return isValidElement<CodeElementProps>(node) && node.type === 'code'
}

function getTextContent(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(getTextContent).join('')
  if (isValidElement<CodeElementProps>(node))
    return getTextContent(node.props.children)

  return ''
}

function languageFromClassName(className?: string) {
  if (!className?.split(' ').includes('hljs')) return undefined

  return className
    ?.split(' ')
    .find((className) => className.startsWith('language-'))
    ?.slice('language-'.length)
}

function hasHighlightTokens(node: ReactNode): boolean {
  if (Array.isArray(node)) return node.some(hasHighlightTokens)
  if (!isValidElement<CodeElementProps>(node)) return false
  if (
    node.props.className
      ?.split(' ')
      .some((className) => className.startsWith('hljs-'))
  )
    return true

  return hasHighlightTokens(node.props.children)
}

export function MarkdownCodeBlock({
  children,
  node: _node,
  ...props
}: MarkdownCodeBlockProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>(
    'idle'
  )
  const code = Children.toArray(children).find(isCodeElement)
  const language = hasHighlightTokens(code?.props.children)
    ? languageFromClassName(code?.props.className)
    : undefined
  const text = getTextContent(code?.props.children)

  useEffect(() => {
    if (copyState === 'idle') return

    const timeout = window.setTimeout(() => setCopyState('idle'), 2_000)
    return () => window.clearTimeout(timeout)
  }, [copyState])

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(text)
      setCopyState('copied')
    } catch {
      setCopyState('failed')
    }
  }

  const copyLabel =
    copyState === 'copied'
      ? 'Copied'
      : copyState === 'failed'
        ? 'Copy failed'
        : 'Copy'

  return (
    <div className="876-code-block relative -mx-4 my-3 overflow-x-auto rounded-none border-x-0 px-4 py-3 font-mono sm:mx-0 sm:rounded-md sm:border-x sm:px-0">
      <div className="absolute top-2 right-2 flex items-center gap-2">
        {language ? (
          <span className="text-xs opacity-60">{language}</span>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Copy code"
          className="bg-background/70 text-muted-foreground hover:text-foreground size-9 text-xs"
          onClick={() => void copy()}
        >
          {copyLabel}
        </Button>
      </div>
      <pre {...props} className="pr-16 sm:px-4 sm:pr-16">
        {children}
      </pre>
      {copyState === 'failed' ? (
        <span role="status" className="text-destructive mt-2 block text-xs">
          Couldn&apos;t copy code. Try again.
        </span>
      ) : null}
    </div>
  )
}
```

### Markdown editor

Source: `packages/ui/src/components/markdown-editor.tsx` (`@876/ui/markdown-editor`). This client component is used for issue comments and their edits. It has Write/Preview tabs, toolbar insertions, and Cmd/Ctrl shortcuts for bold, italic, and links. Preview calls the shared `Markdown` renderer above.

````tsx
'use client'

import { useRef, useState } from 'react'

import { Button } from './button'
import {
  ChatBubbleLeftIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  CodeBracketIcon,
  CommandLineIcon,
  LinkIcon,
  QueueListIcon,
  type IconComponent,
} from '../icons'
import { Markdown } from './markdown'
import { Textarea } from './textarea'

type MarkdownEditorProps = {
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  minRows?: number
  disabled?: boolean
  id?: string
  name?: string
}

type MarkdownTool = {
  label: string
  prefix: string
  suffix: string
  icon?: IconComponent
  mark?: string
  markClassName?: string
}

const tools: readonly MarkdownTool[] = [
  {
    label: 'Bold',
    prefix: '**',
    suffix: '**',
    mark: 'B',
    markClassName: 'font-bold',
  },
  {
    label: 'Italic',
    prefix: '*',
    suffix: '*',
    mark: 'I',
    markClassName: 'font-serif italic',
  },
  {
    label: 'Strike',
    prefix: '~~',
    suffix: '~~',
    mark: 'S',
    markClassName: 'line-through',
  },
  { label: 'Code', prefix: '`', suffix: '`', icon: CodeBracketIcon },
  { label: 'Link', prefix: '[', suffix: '](https://)', icon: LinkIcon },
  { label: 'Bullets', prefix: '- ', suffix: '', icon: QueueListIcon },
  {
    label: 'Numbered',
    prefix: '1. ',
    suffix: '',
    icon: ClipboardDocumentListIcon,
  },
  { label: 'Task', prefix: '- [ ] ', suffix: '', icon: CheckCircleIcon },
  { label: 'Quote', prefix: '> ', suffix: '', icon: ChatBubbleLeftIcon },
  {
    label: 'Block code',
    prefix: '```\n',
    suffix: '\n```',
    icon: CommandLineIcon,
  },
]

export function MarkdownEditor({
  value,
  onValueChange,
  placeholder,
  minRows = 5,
  disabled,
  id,
  name,
}: MarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [tab, setTab] = useState<'write' | 'preview'>('write')

  function apply(prefix: string, suffix: string) {
    const textarea = textareaRef.current
    if (!textarea || disabled) return

    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = value.slice(start, end)
    const next = `${value.slice(0, start)}${prefix}${selected}${suffix}${value.slice(end)}`
    onValueChange(next)
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + prefix.length, end + prefix.length)
    })
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey)) return
    const shortcut = event.key.toLowerCase()
    if (shortcut === 'b') apply('**', '**')
    else if (shortcut === 'i') apply('*', '*')
    else if (shortcut === 'k') apply('[', '](https://)')
    else return
    event.preventDefault()
  }

  return (
    <div
      role="group"
      aria-label="Markdown editor"
      data-slot="markdown-editor"
      data-mode={tab}
      className="bg-background border-border/70 focus-within:border-ring focus-within:ring-ring/25 overflow-hidden rounded-xl border shadow-sm transition-[border-color,box-shadow] focus-within:ring-2"
    >
      <div className="bg-muted/30 border-border/60 flex flex-col gap-2 border-b p-2 sm:flex-row sm:items-center">
        <div className="bg-background/70 border-border/60 flex w-fit rounded-lg border p-0.5">
          <Button
            type="button"
            variant={tab === 'write' ? 'secondary' : 'ghost'}
            size="xs"
            aria-pressed={tab === 'write'}
            disabled={disabled}
            onClick={() => setTab('write')}
          >
            Write
          </Button>
          <Button
            type="button"
            variant={tab === 'preview' ? 'secondary' : 'ghost'}
            size="xs"
            aria-pressed={tab === 'preview'}
            disabled={disabled}
            onClick={() => setTab('preview')}
          >
            Preview
          </Button>
        </div>
        {tab === 'write' ? (
          <div className="876-scroll-none border-border/50 flex gap-1 overflow-x-auto sm:ml-auto sm:border-l sm:pl-2">
            {tools.map(
              ({ label, prefix, suffix, icon: Icon, mark, markClassName }) => (
                <Button
                  key={label}
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={disabled}
                  aria-label={label}
                  title={label}
                  className="text-muted-foreground hover:text-foreground size-9"
                  onClick={() => apply(prefix, suffix)}
                >
                  {Icon ? (
                    <Icon aria-hidden="true" className="size-3.5" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className={`text-[11px] ${markClassName ?? ''}`}
                    >
                      {mark}
                    </span>
                  )}
                </Button>
              )
            )}
          </div>
        ) : null}
      </div>
      {tab === 'write' ? (
        <Textarea
          ref={textareaRef}
          id={id}
          name={name}
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          rows={minRows}
          disabled={disabled}
          className="bg-background min-h-32 resize-y rounded-none border-0 px-4 py-3 text-base shadow-none focus-visible:ring-0"
        />
      ) : (
        <div className="bg-background min-h-32 px-4 py-3">
          {value ? (
            <Markdown content={value} />
          ) : (
            <div className="border-border/60 text-muted-foreground rounded-lg border border-dashed px-4 py-8 text-center text-sm">
              Nothing to preview.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
````

## Issue-page Markdown consumers

### Issue description and summary

Source: `packages/projects-ui/src/issue-detail.tsx`. `issueSummary` extracts the first non-heading, non-code, non-list paragraph from the Markdown source, removes common inline Markdown markers, collapses whitespace, and truncates the plain-text summary to 280 characters. The full description is rendered by `Markdown` inside a native `<details>` element (open by default when the source has at most 700 characters).

````tsx
function issueSummary(description: string | null): string | null {
  const paragraph = description
    ?.split(/\n\s*\n/)
    .map((part) => part.trim())
    .find(
      (part) =>
        part &&
        !part.startsWith('#') &&
        !part.startsWith('```') &&
        !part
          .split('\n')
          .every((line) => /^\s*(?:[-*+]\s|\d+[.)]\s)/.test(line))
    )
  if (!paragraph) return null

  const plainText = paragraph
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~>#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return plainText.length > 280
    ? `${plainText.slice(0, 277).trimEnd()}…`
    : plainText
}

export function IssueDetailBody({
  issue,
  parentIssue = null,
  subIssues = [],
  userLabels = {},
  issuesHref,
}: IssueDetailBodyProps) {
  const summary = issueSummary(issue.description)
  return (
    <div className="space-y-6">
      <Section title="Summary">
        <p className="text-muted-foreground max-w-[78ch] text-sm leading-6">
          {summary ?? 'No summary or description has been added to this issue.'}
        </p>
      </Section>
      {issue.description ? (
        <Section title="Description">
          <details open={issue.description.length <= 700} className="group">
            <summary className="text-info mb-3 min-h-6 cursor-pointer text-sm font-medium marker:hidden hover:underline">
              <span className="group-open:hidden">Show full description</span>
              <span className="hidden group-open:inline">Collapse</span>
            </summary>
            <Markdown
              content={issue.description}
              className="max-w-[78ch] text-sm leading-6 [&_pre]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto"
            />
          </details>
        </Section>
      ) : null}
      {/* Other Overview sections follow: sub-items, relations, fields, etc. */}
    </div>
  )
}
````

### Discussion comments

Source: `packages/projects-ui/src/issue-comments.tsx`. `IssueComments` maps each comment to `CommentItem`. `CommentItem` displays the saved body with `Markdown`; the create and edit forms both use `MarkdownEditor`.

```tsx
// In IssueComments:
{items.map((comment) => (
  <CommentItem
    key={comment.id}
    comment={comment}
    canModify={currentUserId != null && comment.authorUserId === currentUserId}
    authorLabel={
      comment.authorUserId
        ? (userLabels[comment.authorUserId] ?? 'Unknown member')
        : 'Unknown member'
    }
    onUpdateComment={onUpdateComment}
    onDeleteComment={onDeleteComment}
    onUpdated={replaceComment}
    onDeleted={removeComment}
  />
))}

// New-comment form:
<MarkdownEditor
  value={body}
  onValueChange={setBody}
  placeholder="Add a comment in Markdown…"
  disabled={pending}
  minRows={4}
  id="comment-body"
  name="body"
/>

// In CommentItem, while editing:
<MarkdownEditor
  value={draft}
  onValueChange={setDraft}
  disabled={pending}
  minRows={4}
  id={`comment-edit-${comment.id}`}
  name="body"
/>

// In CommentItem, when displaying a saved comment:
<Markdown content={comment.body} className="mt-2" />
```

### Implementation briefs and reports

Source: `apps/projects/src/app/(app)/issues/[issueRef]/_components/issue-implementation-data.tsx`. `BriefCard` renders `brief.bodyMarkdown`; `ReportCard` retrieves the full report and renders `content.data.bodyMarkdown` (or an error banner if that content failed to load). The cards are expandable `<details>` blocks.

```tsx
function BriefCard({
  brief,
  step,
}: {
  brief: ImplementationBrief
  step?: ImplementationStep
}) {
  return (
    <details className="border-primary/70 min-w-0 border-l-[3px] pl-3">
      <summary className="flex min-w-0 cursor-pointer flex-wrap items-center justify-between gap-2 py-1 text-sm">
        <span className="min-w-0">
          <span className="text-muted-foreground text-xs">
            Brief{step ? ` · ${step.title}` : ''}
          </span>
          <span className="ml-2 font-medium">{brief.title}</span>
        </span>
        <Badge variant="outline" className="capitalize">
          {label(brief.status)}
        </Badge>
      </summary>
      <div className="876-markdown min-w-0 pt-3 text-sm leading-6">
        <Markdown content={brief.bodyMarkdown} />
        {/* Scope and forbidden paths are rendered below as code chips. */}
      </div>
    </details>
  )
}

function ReportCard({
  report,
  content,
}: {
  report: AgentExecutionReportSummary
  content: Awaited<ReturnType<typeof projects.delivery.reports.retrieve>>
}) {
  return (
    <details className="border-success min-w-0 border-l-[3px] pl-3">
      <summary>{/* title, status, attribution, and outcome badge */}</summary>
      <div className="space-y-3 pt-3">
        {/* Agent attribution appears before the report body. */}
        {content.error ? (
          <AppError
            title="Report content could not be loaded"
            error={content.error}
            variant="banner"
          />
        ) : (
          <div className="876-markdown min-w-0 text-sm leading-6">
            <Markdown content={content.data.bodyMarkdown} />
          </div>
        )}
        {/* A superseded-report link may follow the body. */}
      </div>
    </details>
  )
}
```

`IssueImplementationData` is the delivery-tab data component. It loads the selected run's steps, executions, verification checks, briefs, and reports. For each report summary it also calls `projects.delivery.reports.retrieve(orgId, report.id)` to get the Markdown body, then passes the report/content pair to `ReportCard`.

## Adjacent delivery detail renderers

The issue page's Delivery tab uses `IssueImplementationData`. If the user follows an execution or report link, these related delivery screens use the same `Markdown` renderer:

| File                                                                       | Markdown fields rendered                                                                                                       |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `apps/projects/src/features/delivery/components/run-detail-panels.tsx`     | report `bodyMarkdown`; phase `goalMarkdown`; step `descriptionMarkdown`; brief `bodyMarkdown`; decision and rationale Markdown |
| `apps/projects/src/features/delivery/components/execution-detail-data.tsx` | step `descriptionMarkdown`; brief `bodyMarkdown`                                                                               |
| `apps/projects/src/features/delivery/components/report-detail-data.tsx`    | report `bodyMarkdown`                                                                                                          |

## Markdown CSS and visual tokens

The renderer's element typography is the `markdownTypography` Tailwind class string shown above. Code block theme styles live in `packages/ui/src/876.css` under “Markdown code highlighting”; `876-code-block` uses these custom properties:

| Token              | Light     | Dark      |
| ------------------ | --------- | --------- |
| `--code-bg`        | `#fafafa` | `#282c34` |
| `--code-fg`        | `#383a42` | `#abb2bf` |
| `--code-border`    | `#e5e5e6` | `#3e4451` |
| `--code-inline-bg` | `#f0f0f1` | `#2c313a` |
| `--code-comment`   | `#a0a1a7` | `#5c6370` |
| `--code-keyword`   | `#a626a4` | `#c678dd` |
| `--code-tag`       | `#e45649` | `#e06c75` |
| `--code-string`    | `#50a14f` | `#98c379` |
| `--code-number`    | `#986801` | `#d19a66` |
| `--code-builtin`   | `#c18401` | `#e6c07b` |
| `--code-function`  | `#4078f2` | `#61aeee` |
| `--code-literal`   | `#0184bb` | `#56b6c2` |

The CSS applies the dark values under `:root[data-theme='dark']` and under a dark system preference when the root does not specify a light theme. Inline code uses `--code-inline-bg`; fenced blocks use `--code-bg`, `--code-fg`, and `--code-border`.
