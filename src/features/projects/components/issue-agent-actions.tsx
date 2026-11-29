'use client'

import { ChevronDown, Copy } from '@/components/ui/icons'
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '@/components/ui/components/dropdown-menu'
import { useState, type ReactElement } from 'react'

import { formatAgentPrompt } from '@876/projects/agent-brief'
import { issueBranchName } from '@/features/projects/branch-name'
import { ProjectsButton } from '@/design-system/primitives/projects-button'
import {
  ProjectsMenuContent,
  ProjectsMenuItem,
} from '@/design-system/primitives/projects-menu'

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
      <ProjectsMenuItem
        onClick={() => void copy('Copied ref', issueRef)}
        className={menuItemsClassName}
      >
        Copy ref
      </ProjectsMenuItem>
      <ProjectsMenuItem
        onClick={() => void copy('Copied link', issueUrl)}
        className={menuItemsClassName}
      >
        Copy link
      </ProjectsMenuItem>
      <ProjectsMenuItem
        onClick={() => void copy('Copied branch name', issueBranchName(issueRef, title))}
        className={menuItemsClassName}
      >
        Copy branch name
      </ProjectsMenuItem>
      <ProjectsMenuItem
        onClick={() => void copy('Copied full brief', brief)}
        className={`flex-col items-start gap-0.5 ${menuItemsClassName ?? ''}`}
      >
        <span>Copy full brief</span>
        <span className="text-fg-muted text-tiny">
          For an agent without MCP access
        </span>
      </ProjectsMenuItem>
    </>
  )

  if (mode === 'menu-items') return items
  if (mode === 'icon') {
    return (
      <>
        <ProjectsButton
          type="button"
          variant="secondary"
          size="icon"
          onClick={() => void copy('Copied for agent', prompt)}
          aria-label="Copy for agent"
          title="Copy for agent"
        >
          <Copy aria-hidden="true" />
        </ProjectsButton>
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
      <ProjectsButton
        type="button"
        variant="secondary"
        onClick={() => void copy('Copied for agent', prompt)}
      >
        <Copy aria-hidden="true" />
        {copied ?? 'Copy for agent'}
      </ProjectsButton>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="border-line bg-surface text-fg-muted hover:bg-surface-2 hover:text-fg inline-flex size-8 cursor-pointer items-center justify-center rounded-[9px] border transition-colors"
          aria-label="More copy options"
          title="More copy options"
        >
          <ChevronDown aria-hidden="true" className="size-3.5" />
        </DropdownMenuTrigger>
        <ProjectsMenuContent align="end" className="w-64">
          <ProjectsMenuItem
            onClick={() => void copy('Copied for agent', prompt)}
          >
            Copy for agent
          </ProjectsMenuItem>
          {items}
        </ProjectsMenuContent>
      </DropdownMenu>
      {copyError ? (
        <span role="alert" className="text-bad text-xs">
          Could not copy. Try again.
        </span>
      ) : null}
    </div>
  )
}
