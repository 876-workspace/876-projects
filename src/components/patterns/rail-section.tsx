'use client'

import type { ReactNode } from 'react'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/design-system/data/accordion'

/**
 * Collapsible rail section for record-detail sticky rails, built on Console's
 * `Accordion`.
 */
export function RailSection({
  title,
  summary,
  defaultOpen = false,
  children,
}: {
  title: string
  summary?: ReactNode
  defaultOpen?: boolean
  children: ReactNode
}) {
  return (
    <Accordion
      defaultValue={defaultOpen ? ['section'] : []}
      className="border-divider border-t first:border-t-0"
    >
      <AccordionItem value="section">
        <AccordionTrigger className="text-small min-h-10 gap-2 px-3.5 py-2 hover:bg-hover">
          <span className="text-fg">{title}</span>
          {summary !== undefined ? (
            <span className="text-fg-muted text-caption ml-auto min-w-0 truncate pr-1 font-normal">
              {summary}
            </span>
          ) : null}
        </AccordionTrigger>
        <AccordionContent className="px-3.5 pt-0.5 pb-3.5 [&_a]:no-underline">
          {children}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  )
}
