'use client'

import { ChevronDown, Copy } from '@/components/ui/icons'
import { useState, type ReactElement } from 'react'

import { formatAgentPrompt } from '@876/projects/agent-brief'
import { issueBranchName } from '@/features/projects/branch-name'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/design-system/overlays/dropdown-menu'
import { Button } from '@/design-system/primitives/button'

export function IssueAgentActions({
  issueRef,
  brief,
  issueUrl,
  mode = 'split',
  menuItemsClassName,
}: {
  issueRef: string
  brief: string
  issueUrl: string
  mode?: 'split' | 'icon' | 'menu-items'
  menuItemsClassName?: string
}): ReactElement {
  const [copyError, setCopyError] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)
  const title = brief.split('\n', 1)[0]?.replace(/^# [^—]+ — /, '') ?? issueRef
  const prompt = formatAgentPrompt({ identifier: issueRef, title })

  async function copy(label: string, value: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      setCopyError(false)
    } catch {
      setCopied(null)
      setCopyError(true)
    }
  }

  const items = (
    <>
      <DropdownMenuItem
        onClick={() => void copy('Copied ref', issueRef)}
        className={menuItemsClassName}
      >
        Copy ref
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => void copy('Copied link', issueUrl)}
        className={menuItemsClassName}
      >
        Copy link
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() =>
          void copy('Copied branch name', issueBranchName(issueRef, title))
        }
        className={menuItemsClassName}
      >
        Copy branch name
      </DropdownMenuItem>
      <DropdownMenuItem
        onClick={() => void copy('Copied full brief', brief)}
        className={`flex-col items-start gap-0.5 ${menuItemsClassName ?? ''}`}
      >
        <span>Copy full brief</span>
        <span className="text-fg-muted text-caption">
          For an agent without MCP access
        </span>
      </DropdownMenuItem>
    </>
  )

  if (mode === 'menu-items') return items
  if (mode === 'icon') {
    return (
      <>
        <Button
          type="button"
          variant="secondary"
          size="icon"
          onClick={() => void copy('Copied for agent', prompt)}
          aria-label="Copy for agent"
          title="Copy for agent"
        >
          <Copy aria-hidden="true" />
        </Button>
        {copyError ? (
          <span role="alert" className="sr-only">
            Could not copy. Try again.
          </span>
        ) : copied ? (
          <span role="status" className="sr-only">
            {copied}
          </span>
        ) : null}
      </>
    )
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        variant="secondary"
        onClick={() => void copy('Copied for agent', prompt)}
      >
        <Copy aria-hidden="true" />
        {copied ?? 'Copy for agent'}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="border-line bg-raised text-fg-muted hover:bg-filled hover:text-fg inline-flex size-8 cursor-pointer items-center justify-center rounded-[9px] border transition-colors"
          aria-label="More copy options"
          title="More copy options"
        >
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuItem
            onClick={() => void copy('Copied for agent', prompt)}
          >
            Copy for agent
          </DropdownMenuItem>
          {items}
        </DropdownMenuContent>
      </DropdownMenu>
      {copyError ? (
        <span role="alert" className="text-bad text-xs">
          Could not copy. Try again.
        </span>
      ) : null}
    </div>
  )
}
