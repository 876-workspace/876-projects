'use client'

import {
  importMarkdown,
  richDocToPlainText,
  validateRichDocComment,
  type RichDoc,
  type RichDocLoss,
} from '@876/projects/richdoc'
import { Button } from '@/components/ui/components/button'
import { Textarea } from '@/components/ui/components/textarea'
import dynamic from 'next/dynamic'
import { useState } from 'react'

import type { ArtifactSource } from '../artifact/artifact-dialog.js'
import type {
  PickedReference,
  RichDocEditorMember,
  RichDocEditorProfile,
} from './editor.js'
import { summarizeLosses } from './format.js'
import { Spinner } from '@/components/ui/components/spinner'

// Tiptap and ProseMirror are client-only, so keep them out of the server bundle.
const RichDocEditorLazy = dynamic(
  () => import('./editor.js').then((module) => module.RichDocEditor),
  {
    ssr: false,
    loading: () => (
      <p className="text-muted-foreground text-sm">
        <Spinner aria-label="Loading rich editor" />
      </p>
    ),
  }
)

export type RichDocFieldValue =
  | { contentFormat: 'markdown'; body: string }
  | { contentFormat: 'richdoc'; content: RichDoc }

export function richDocFieldIsEmpty(value: RichDocFieldValue): boolean {
  if (value.contentFormat === 'markdown') return value.body.trim() === ''
  return richDocToPlainText(value.content).trim() === ''
}

/**
 * Body field: Markdown textarea with explicit conversion to the rich editor,
 * or the rich editor with a read-only Markdown fallback. The Tiptap chunk
 * loads only when rich mode renders. Hosts own requests, navigation, and
 * session; this component only edits and emits values. The comment profile
 * constrains menus and refuses conversions outside the compact subset; the
 * API revalidates every write.
 */
export function RichDocField({
  id,
  label,
  initialFormat,
  markdown,
  richdoc,
  members,
  disabled,
  rows,
  profile = 'plan',
  onPickReference,
  artifactSource,
  onChange,
  onSendKey,
}: {
  id: string
  label: string
  initialFormat: 'markdown' | 'richdoc'
  markdown: string
  richdoc?: RichDoc | null
  members: readonly RichDocEditorMember[]
  disabled?: boolean
  rows?: number
  profile?: RichDocEditorProfile
  onPickReference?: () => Promise<PickedReference | null>
  artifactSource?: ArtifactSource
  onChange: (value: RichDocFieldValue) => void
  onSendKey?: (event: KeyboardEvent) => boolean
}) {
  const [mode, setMode] = useState<'markdown' | 'rich'>(() =>
    initialFormat === 'richdoc' && richdoc ? 'rich' : 'markdown'
  )
  const [markdownText, setMarkdownText] = useState(markdown)
  const [richValue, setRichValue] = useState<RichDoc | null>(richdoc ?? null)
  const [losses, setLosses] = useState<readonly RichDocLoss[] | null>(null)
  const [showFallback, setShowFallback] = useState(false)
  const [convertError, setConvertError] = useState<string | null>(null)
  const converted = initialFormat === 'markdown' && mode === 'rich'

  function convertToRich() {
    const result = importMarkdown(markdownText)
    if (profile === 'comment') {
      const checked = validateRichDocComment(result.doc)
      if (!checked.success) {
        setConvertError(
          `This text uses blocks comments do not support: ${checked.issues
            .map((issue) => issue.message)
            .join(' ')}`
        )
        return
      }
    }
    setConvertError(null)
    setRichValue(result.doc)
    setLosses(result.losses)
    setMode('rich')
    onChange({ contentFormat: 'richdoc', content: result.doc })
  }

  function discardRich() {
    setRichValue(null)
    setLosses(null)
    setMode('markdown')
    onChange({ contentFormat: 'markdown', body: markdownText })
  }

  if (mode === 'markdown') {
    return (
      <div className="space-y-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <Textarea
          id={id}
          value={markdownText}
          disabled={disabled}
          rows={rows ?? 24}
          className="font-mono text-sm"
          onKeyDown={(event) => {
            if (!disabled && onSendKey?.(event.nativeEvent))
              event.preventDefault()
          }}
          onChange={(event) => {
            setMarkdownText(event.target.value)
            onChange({ contentFormat: 'markdown', body: event.target.value })
          }}
        />
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={convertToRich}
          >
            Convert to rich document
          </Button>
          {convertError ? (
            <p role="alert" className="text-destructive mt-1 text-xs">
              {convertError}
            </p>
          ) : null}
          <p className="text-muted-foreground mt-1 text-xs">
            Switches this body to the block editor. The Markdown above is kept
            as the conversion source.
          </p>
        </div>
      </div>
    )
  }

  if (!richValue) return null
  const notice = losses ? summarizeLosses(losses) : null
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={`${id}-label`} className="text-sm font-medium">
          {label}
        </span>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={() => setShowFallback((value) => !value)}
          >
            {showFallback ? 'Hide Markdown' : 'Markdown fallback'}
          </Button>
          {converted ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={disabled}
              onClick={discardRich}
            >
              Discard rich edits
            </Button>
          ) : null}
        </div>
      </div>
      {notice ? (
        <p role="status" className="text-muted-foreground text-xs">
          {notice} The original Markdown stays available under “Markdown
          fallback”.
        </p>
      ) : null}
      {showFallback ? (
        <Textarea
          aria-label={`${label} Markdown fallback`}
          value={markdown}
          readOnly
          rows={Math.min(12, rows ?? 12)}
          className="font-mono text-sm"
        />
      ) : null}
      <RichDocEditorLazy
        value={richValue}
        label={label}
        profile={profile}
        readOnly={disabled}
        onSendKey={onSendKey}
        members={[...members]}
        onPickReference={onPickReference}
        artifactSource={artifactSource}
        onChange={(doc) => {
          setRichValue(doc)
          onChange({ contentFormat: 'richdoc', content: doc })
        }}
      />
    </div>
  )
}
