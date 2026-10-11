'use client'

import { useState } from 'react'

import { ProjectsButton } from '@/design-system/primitives/projects-button'

/** Projects-owned one-time secret reveal with copy action. */
export function ProjectsOneTimeSecret({ secret }: { secret: string }) {
  const [copied, setCopied] = useState(false)

  async function handleCopy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section
      data-slot="one-time-secret"
      className="border-line bg-surface flex flex-col gap-3 rounded-[18px] border p-5"
      aria-label="New client secret"
    >
      <h3 className="text-fg text-[13px] font-medium">Client secret created</h3>
      <p className="text-fg-muted text-[12.5px]">
        Copy the secret now — it will not be shown again.
      </p>
      <code
        data-slot="one-time-secret-value"
        className="bg-surface-2 text-fg block rounded-[9px] px-3 py-2 font-mono text-[12.5px] break-all"
      >
        {secret}
      </code>
      <div>
        <ProjectsButton
          type="button"
          variant="secondary"
          onClick={() => {
            void handleCopy()
          }}
        >
          {copied ? 'Copied' : 'Copy'}
        </ProjectsButton>
      </div>
    </section>
  )
}
