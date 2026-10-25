'use client'

import Image from '@tiptap/extension-image'
import Link from '@tiptap/extension-link'
import { TableKit } from '@tiptap/extension-table'
import TextAlign from '@tiptap/extension-text-align'
import { Color, TextStyle } from '@tiptap/extension-text-style'
import Underline from '@tiptap/extension-underline'
import Youtube from '@tiptap/extension-youtube'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import * as React from 'react'

import {
  Bars3BottomLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  CodeBracketIcon,
  EllipsisHorizontalIcon,
  PhotoIcon,
  PlayCircleIcon,
  TableCellsIcon,
  AlignCenter,
  AlignLeft,
  AlignRight,
  LinkSlash,
  Link2,
  ListBullet,
  ListOrdered,
  Strikethrough,
  Underline as UnderlineIcon,
} from '../icons.js'
import { cn } from '../lib/utils.js'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from './dropdown-menu.js'

export interface RichTextEditorProps {
  id?: string
  value: string
  onChange: (html: string) => void
  disabled?: boolean
  className?: string
  /**
   * `basic` is the compact email toolbar. `full` is the storefront content
   * toolbar: block formats, colour, media, tables, and an HTML source view.
   */
  toolbar?: 'basic' | 'full'
}

type Draft = { kind: 'link' | 'image' | 'video'; value: string }

const DRAFT_FIELDS = {
  link: { label: 'Link URL', placeholder: 'https://example.com' },
  image: { label: 'Image URL', placeholder: 'https://example.com/image.png' },
  video: {
    label: 'YouTube URL',
    placeholder: 'https://www.youtube.com/watch?v=…',
  },
} as const

const BLOCK_FORMATS = [
  { level: 0, label: 'Paragraph', className: 'text-sm' },
  { level: 1, label: 'Heading 1', className: 'text-3xl font-semibold' },
  { level: 2, label: 'Heading 2', className: 'text-2xl font-semibold' },
  { level: 3, label: 'Heading 3', className: 'text-xl font-semibold' },
  { level: 4, label: 'Heading 4', className: 'text-lg font-semibold' },
  { level: 5, label: 'Heading 5', className: 'text-base font-semibold' },
  { level: 6, label: 'Heading 6', className: 'text-sm font-semibold' },
] as const

type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6

const TEXT_COLORS = [
  { label: 'Default', value: null },
  { label: 'Gray', value: '#6b7280' },
  { label: 'Red', value: '#dc2626' },
  { label: 'Orange', value: '#ea580c' },
  { label: 'Yellow', value: '#ca8a04' },
  { label: 'Green', value: '#16a34a' },
  { label: 'Blue', value: '#2563eb' },
  { label: 'Purple', value: '#9333ea' },
] as const

// Storefront media is rendered to shoppers, so only absolute https sources
// are accepted; a data: or javascript: URL never reaches the document.
export function normalizeMediaSrc(raw: string): string | null {
  const trimmed = raw.trim()
  try {
    const url = new URL(trimmed)
    return url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

const triggerClass = cn(
  'inline-flex h-8 items-center justify-center gap-1 rounded-md px-1.5 text-sm transition-colors',
  'hover:bg-muted focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:outline-none',
  'disabled:pointer-events-none disabled:opacity-50 data-popup-open:bg-muted'
)

// Email links must work outside the app, and the body is later rendered as
// HTML: only these schemes are accepted. A bare host gets https.
const LINK_SCHEMES = new Set(['https:', 'http:', 'mailto:', 'tel:'])

export function normalizeLinkHref(raw: string): string | null {
  const trimmed = raw.trim()
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*:)/.exec(trimmed)?.[1]?.toLowerCase()
  if (scheme) return LINK_SCHEMES.has(scheme) ? trimmed : null
  if (trimmed.startsWith('/') || trimmed.startsWith('#')) return null
  return `https://${trimmed}`
}

function ToolbarButton({
  label,
  pressed,
  disabled,
  onClick,
  children,
}: {
  label: string
  pressed?: boolean
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-md text-sm transition-colors',
        'hover:bg-muted focus-visible:ring-ring/50 focus-visible:ring-3 focus-visible:outline-none',
        'disabled:pointer-events-none disabled:opacity-50',
        pressed && 'bg-brand-accent-subtle text-foreground'
      )}
    >
      {children}
    </button>
  )
}

export function RichTextEditor({
  id,
  value,
  onChange,
  disabled = false,
  className,
  toolbar = 'basic',
}: RichTextEditorProps) {
  const onChangeRef = React.useRef(onChange)
  onChangeRef.current = onChange
  const [draft, setDraft] = React.useState<Draft | null>(null)
  const [source, setSource] = React.useState<string | null>(null)

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ link: false, underline: false }),
        Link.configure({
          openOnClick: false,
          isAllowedUri: (url) => normalizeLinkHref(url) === url,
        }),
        Underline,
        TextAlign.configure({ types: ['heading', 'paragraph'] }),
        TextStyle,
        Color,
        Image.configure({
          allowBase64: false,
          HTMLAttributes: { class: 'max-w-full rounded-md' },
        }),
        Youtube.configure({ nocookie: true, width: 640, height: 360 }),
        TableKit.configure({ table: { resizable: false } }),
      ],
      content: value,
      editable: !disabled,
      immediatelyRender: false,
      editorProps: {
        attributes: {
          ...(id ? { id } : null),
          class: 'min-h-80 w-full px-3 py-2 text-sm outline-none',
        },
      },
      onUpdate: ({ editor: updated }) => {
        onChangeRef.current(updated.getHTML())
      },
    },
    []
  )

  const toolbarState = useEditorState({
    editor,
    selector: (ctx) => {
      // The snapshot editor is null until the instance mounts; every flag
      // defaults to inactive so the toolbar renders unpressed.
      const current = ctx.editor
      if (!current) {
        return {
          bold: false,
          italic: false,
          underline: false,
          strike: false,
          bulletList: false,
          orderedList: false,
          alignLeft: false,
          alignCenter: false,
          alignRight: false,
          link: false,
          heading: 0,
          color: null as string | null,
          table: false,
        }
      }
      const level = [1, 2, 3, 4, 5, 6].find((candidate) =>
        current.isActive('heading', { level: candidate })
      )
      return {
        bold: current.isActive('bold'),
        italic: current.isActive('italic'),
        underline: current.isActive('underline'),
        strike: current.isActive('strike'),
        bulletList: current.isActive('bulletList'),
        orderedList: current.isActive('orderedList'),
        alignLeft: current.isActive({ textAlign: 'left' }),
        alignCenter: current.isActive({ textAlign: 'center' }),
        alignRight: current.isActive({ textAlign: 'right' }),
        link: current.isActive('link'),
        heading: level ?? 0,
        color: (current.getAttributes('textStyle').color as string) ?? null,
        table: current.isActive('table'),
      }
    },
  })

  React.useEffect(() => {
    if (editor) editor.setEditable(!disabled)
  }, [editor, disabled])

  React.useEffect(() => {
    if (!editor) return
    if (editor.getHTML() !== value) {
      editor.commands.setContent(value, { emitUpdate: false })
    }
  }, [editor, value])

  if (!editor) return null
  const active = toolbarState ?? {
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    bulletList: false,
    orderedList: false,
    alignLeft: false,
    alignCenter: false,
    alignRight: false,
    link: false,
    heading: 0,
    color: null,
    table: false,
  }

  const openLinkDraft = () => {
    setDraft({ kind: 'link', value: editor.getAttributes('link').href ?? '' })
  }

  const applyDraft = () => {
    if (draft === null) return
    if (!draft.value.trim()) {
      setDraft(null)
      return
    }
    if (draft.kind === 'link') {
      const href = normalizeLinkHref(draft.value)
      if (href) editor.chain().focus().setLink({ href }).run()
    } else {
      const src = normalizeMediaSrc(draft.value)
      if (src && draft.kind === 'image')
        editor.chain().focus().setImage({ src }).run()
      if (src && draft.kind === 'video')
        editor.chain().focus().setYoutubeVideo({ src }).run()
    }
    setDraft(null)
  }

  const toggleSource = () => {
    if (source === null) {
      setDraft(null)
      setSource(editor.getHTML())
      return
    }
    editor.commands.setContent(source, { emitUpdate: true })
    setSource(null)
  }

  const toggleLink = () => {
    if (editor.isActive('link')) {
      editor.chain().focus().unsetLink().run()
      setDraft(null)
    } else {
      openLinkDraft()
    }
  }

  const activeFormat =
    BLOCK_FORMATS.find((format) => format.level === active.heading) ??
    BLOCK_FORMATS[0]
  const inSource = source !== null
  const draftField = draft ? DRAFT_FIELDS[draft.kind] : null

  return (
    <div
      data-slot="rich-text-editor"
      className={cn(
        'border-input focus-within:border-ring focus-within:ring-ring/50 rounded-md border bg-transparent shadow-xs transition-[color,box-shadow] focus-within:ring-3',
        className
      )}
    >
      <div
        role="toolbar"
        aria-label="Formatting"
        className="border-border flex flex-wrap items-center gap-0.5 border-b px-2 py-1.5"
      >
        {toolbar === 'full' ? (
          <>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Text format"
                disabled={disabled || inSource}
                className={cn(triggerClass, 'min-w-28 justify-between px-2')}
              >
                {activeFormat.label}
                <ChevronDownIcon aria-hidden className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-52">
                {BLOCK_FORMATS.map((format) => (
                  <DropdownMenuItem
                    key={format.level}
                    onClick={() => {
                      const chain = editor.chain().focus()
                      if (format.level === 0) chain.setParagraph().run()
                      else
                        chain
                          .setHeading({ level: format.level as HeadingLevel })
                          .run()
                    }}
                    className="gap-2 py-2"
                  >
                    <CheckIcon
                      aria-hidden
                      className={cn(
                        'text-brand-accent size-4',
                        format.level !== active.heading && 'invisible'
                      )}
                    />
                    <span className={format.className}>{format.label}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <ToolbarButton
              label="Bold"
              pressed={active.bold}
              disabled={disabled || inSource}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <span aria-hidden className="font-bold">
                B
              </span>
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              pressed={active.italic}
              disabled={disabled || inSource}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <span aria-hidden className="font-serif italic">
                I
              </span>
            </ToolbarButton>
            <ToolbarButton
              label="Underline"
              pressed={active.underline}
              disabled={disabled || inSource}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon aria-hidden className="size-4" />
            </ToolbarButton>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Text color"
                disabled={disabled || inSource}
                className={triggerClass}
              >
                <span aria-hidden className="flex flex-col items-center">
                  <span className="text-sm leading-none font-semibold">A</span>
                  <span
                    className="mt-0.5 h-0.5 w-3.5 rounded-full"
                    style={{ background: active.color ?? 'currentColor' }}
                  />
                </span>
                <ChevronDownIcon aria-hidden className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-40">
                {TEXT_COLORS.map((color) => (
                  <DropdownMenuItem
                    key={color.label}
                    onClick={() => {
                      const chain = editor.chain().focus()
                      if (color.value) chain.setColor(color.value).run()
                      else chain.unsetColor().run()
                    }}
                  >
                    <span
                      aria-hidden
                      className="border-border size-4 rounded-full border"
                      style={{ background: color.value ?? 'transparent' }}
                    />
                    {color.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Alignment"
                disabled={disabled || inSource}
                className={triggerClass}
              >
                {active.alignCenter ? (
                  <AlignCenter aria-hidden className="size-4" />
                ) : active.alignRight ? (
                  <AlignRight aria-hidden className="size-4" />
                ) : (
                  <Bars3BottomLeftIcon aria-hidden className="size-4" />
                )}
                <ChevronDownIcon aria-hidden className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().setTextAlign('left').run()
                  }
                >
                  <AlignLeft aria-hidden /> Left
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().setTextAlign('center').run()
                  }
                >
                  <AlignCenter aria-hidden /> Center
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().setTextAlign('right').run()
                  }
                >
                  <AlignRight aria-hidden /> Right
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <ToolbarButton
              label={active.link ? 'Remove link' : 'Add link'}
              pressed={active.link}
              disabled={disabled || inSource}
              onClick={toggleLink}
            >
              {active.link ? (
                <LinkSlash aria-hidden className="size-4" />
              ) : (
                <Link2 aria-hidden className="size-4" />
              )}
            </ToolbarButton>
            <ToolbarButton
              label="Insert image"
              disabled={disabled || inSource}
              onClick={() => setDraft({ kind: 'image', value: '' })}
            >
              <PhotoIcon aria-hidden className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Insert video"
              disabled={disabled || inSource}
              onClick={() => setDraft({ kind: 'video', value: '' })}
            >
              <PlayCircleIcon aria-hidden className="size-4" />
            </ToolbarButton>
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="Table"
                disabled={disabled || inSource}
                className={triggerClass}
              >
                <TableCellsIcon aria-hidden className="size-4" />
                <ChevronDownIcon aria-hidden className="size-3.5" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-44">
                <DropdownMenuItem
                  onClick={() =>
                    editor
                      .chain()
                      .focus()
                      .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
                      .run()
                  }
                >
                  Insert table
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={!active.table}
                  onClick={() => editor.chain().focus().addRowAfter().run()}
                >
                  Add row
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!active.table}
                  onClick={() => editor.chain().focus().addColumnAfter().run()}
                >
                  Add column
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!active.table}
                  onClick={() => editor.chain().focus().deleteRow().run()}
                >
                  Delete row
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!active.table}
                  onClick={() => editor.chain().focus().deleteColumn().run()}
                >
                  Delete column
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={!active.table}
                  onClick={() => editor.chain().focus().deleteTable().run()}
                >
                  Delete table
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="More formatting"
                disabled={disabled || inSource}
                className={triggerClass}
              >
                <EllipsisHorizontalIcon aria-hidden className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-44">
                <DropdownMenuItem
                  onClick={() => editor.chain().focus().toggleStrike().run()}
                >
                  <Strikethrough aria-hidden /> Strikethrough
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().toggleBulletList().run()
                  }
                >
                  <ListBullet aria-hidden /> Bullet list
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().toggleOrderedList().run()
                  }
                >
                  <ListOrdered aria-hidden /> Numbered list
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().toggleBlockquote().run()
                  }
                >
                  Quote
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().setHorizontalRule().run()
                  }
                >
                  Divider
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() =>
                    editor.chain().focus().clearNodes().unsetAllMarks().run()
                  }
                >
                  Clear formatting
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <span className="ml-auto" />
            <ToolbarButton
              label={inSource ? 'Show editor' : 'Show HTML'}
              pressed={inSource}
              disabled={disabled}
              onClick={toggleSource}
            >
              <CodeBracketIcon aria-hidden className="size-4" />
            </ToolbarButton>
          </>
        ) : (
          <>
            <ToolbarButton
              label="Bold"
              pressed={active.bold}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <span aria-hidden className="font-bold">
                B
              </span>
            </ToolbarButton>
            <ToolbarButton
              label="Italic"
              pressed={active.italic}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <span aria-hidden className="font-serif italic">
                I
              </span>
            </ToolbarButton>
            <ToolbarButton
              label="Underline"
              pressed={active.underline}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon aria-hidden className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Strikethrough"
              pressed={active.strike}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough aria-hidden className="size-4" />
            </ToolbarButton>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <ToolbarButton
              label="Bullet list"
              pressed={active.bulletList}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <ListBullet aria-hidden className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Numbered list"
              pressed={active.orderedList}
              disabled={disabled}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered aria-hidden className="size-4" />
            </ToolbarButton>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <ToolbarButton
              label="Align left"
              pressed={active.alignLeft}
              disabled={disabled}
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
            >
              <AlignLeft aria-hidden className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Align center"
              pressed={active.alignCenter}
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().setTextAlign('center').run()
              }
            >
              <AlignCenter aria-hidden className="size-4" />
            </ToolbarButton>
            <ToolbarButton
              label="Align right"
              pressed={active.alignRight}
              disabled={disabled}
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
            >
              <AlignRight aria-hidden className="size-4" />
            </ToolbarButton>
            <span aria-hidden className="bg-border mx-1 h-5 w-px" />
            <ToolbarButton
              label={active.link ? 'Remove link' : 'Add link'}
              pressed={active.link}
              disabled={disabled}
              onClick={toggleLink}
            >
              {active.link ? (
                <LinkSlash aria-hidden className="size-4" />
              ) : (
                <Link2 aria-hidden className="size-4" />
              )}
            </ToolbarButton>
            <ToolbarButton
              label="Clear formatting"
              disabled={disabled}
              onClick={() =>
                editor.chain().focus().clearNodes().unsetAllMarks().run()
              }
            >
              <span aria-hidden className="text-xs font-medium">
                Clear
              </span>
            </ToolbarButton>
          </>
        )}
      </div>
      {draft !== null && draftField ? (
        <form
          className="border-border flex items-center gap-2 border-b px-2 py-1.5"
          onSubmit={(event) => {
            event.preventDefault()
            applyDraft()
          }}
        >
          <label
            htmlFor={`rich-text-editor-${draft.kind}-url`}
            className="sr-only"
          >
            {draftField.label}
          </label>
          <input
            id={`rich-text-editor-${draft.kind}-url`}
            autoFocus
            inputMode="url"
            placeholder={draftField.placeholder}
            value={draft.value}
            disabled={disabled}
            onChange={(event) =>
              setDraft({ kind: draft.kind, value: event.target.value })
            }
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDraft(null)
            }}
            className="border-input focus-visible:border-ring h-8 min-w-0 flex-1 rounded-md border bg-transparent px-2.5 text-sm outline-none"
          />
          <button
            type="submit"
            disabled={disabled}
            className="hover:bg-muted inline-flex h-8 items-center rounded-md px-2.5 text-sm font-medium disabled:opacity-50"
          >
            Apply
          </button>
        </form>
      ) : null}
      {inSource ? (
        <textarea
          aria-label="HTML source"
          value={source}
          disabled={disabled}
          onChange={(event) => setSource(event.target.value)}
          className="min-h-80 w-full resize-y bg-transparent px-3 py-2 font-mono text-xs outline-none"
        />
      ) : null}
      <EditorContent
        editor={editor}
        hidden={inSource}
        className="[&_.tiptap_th]:bg-muted [&_.tiptap_a]:text-brand-accent [&_.tiptap_a]:underline [&_.tiptap_blockquote]:border-l-2 [&_.tiptap_blockquote]:pl-3 [&_.tiptap_h1]:text-lg [&_.tiptap_h1]:font-semibold [&_.tiptap_h2]:text-base [&_.tiptap_h2]:font-semibold [&_.tiptap_h3]:text-base [&_.tiptap_h3]:font-semibold [&_.tiptap_h4]:font-semibold [&_.tiptap_h5]:font-semibold [&_.tiptap_h6]:font-semibold [&_.tiptap_hr]:my-3 [&_.tiptap_iframe]:max-w-full [&_.tiptap_ol]:my-2 [&_.tiptap_ol]:list-decimal [&_.tiptap_ol]:pl-6 [&_.tiptap_p]:my-2 [&_.tiptap_table]:my-2 [&_.tiptap_table]:w-full [&_.tiptap_table]:border-collapse [&_.tiptap_td]:border [&_.tiptap_td]:px-2 [&_.tiptap_td]:py-1 [&_.tiptap_th]:border [&_.tiptap_th]:px-2 [&_.tiptap_th]:py-1 [&_.tiptap_th]:text-left [&_.tiptap_ul]:my-2 [&_.tiptap_ul]:list-disc [&_.tiptap_ul]:pl-6"
      />
    </div>
  )
}

export default RichTextEditor
