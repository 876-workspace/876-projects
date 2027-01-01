'use client'

import Link from 'next/link'
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from 'react'

import { Switch } from '@/design-system/forms/switch'
import { cn } from '@/lib/utils'

import { PART_GROUPS, partAt, PARTS, type Part } from './parts'

type Box = { top: number; left: number; width: number; height: number }

const NUMBERS = new Map(PARTS.map((part) => [part.id, part.number]))

/** The first visible match of each part, measured from the stage's corner. */
function measure(stage: HTMLElement): Record<string, Box> {
  const origin = stage.getBoundingClientRect()
  const boxes: Record<string, Box> = {}
  for (const part of PARTS)
    for (const element of stage.querySelectorAll(part.selector)) {
      const rect = element.getBoundingClientRect()
      if (!rect.width || !rect.height || element.closest('[inert]')) continue
      boxes[part.id] = {
        top: rect.top - origin.top,
        left: rect.left - origin.left,
        width: rect.width,
        height: rect.height,
      }
      break
    }
  return boxes
}

function PartDetail({ part, shown }: { part: Part; shown: boolean }) {
  const rows = [
    ['Shows', part.shows],
    ['Comes from', part.source],
    ['Why', part.why],
    ...(part.note ? [['Good to know', part.note]] : []),
  ]
  return (
    <div data-testid="part-detail">
      <h2 className="text-fg text-sm font-semibold">
        {NUMBERS.get(part.id)}. {part.name}
      </h2>
      {shown ? null : (
        <p className="text-fg-muted mt-1 text-xs">
          {part.removed
            ? 'Removed from the live view.'
            : 'Not on screen right now.'}
        </p>
      )}
      <dl className="mt-2 space-y-2 text-[13px] leading-5">
        {rows.map(([label, text]) => (
          <div key={label}>
            <dt className="text-fg-muted text-xs">{label}</dt>
            <dd className="text-fg">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** The live view with its parts numbered, and what each one is beside it. */
export function PartFinder({
  view,
  children,
}: {
  view: 'template' | 'live'
  children: ReactNode
}) {
  const stage = useRef<HTMLDivElement>(null)
  const [naming, setNaming] = useState(true)
  const [boxes, setBoxes] = useState<Record<string, Box>>({})
  const [hovered, setHovered] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  // The template opens once, so every part is there to point at.
  useEffect(() => {
    if (view !== 'template') return
    stage.current
      ?.querySelector<HTMLElement>(
        'article header > button[aria-expanded="false"]'
      )
      ?.click()
  }, [view])

  useEffect(() => {
    const element = stage.current
    if (!element || !naming) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => setBoxes(measure(element)))
    }
    update()
    const resize = new ResizeObserver(update)
    resize.observe(element)
    const mutation = new MutationObserver(update)
    mutation.observe(element, {
      childList: true,
      subtree: true,
      characterData: true,
      attributeFilter: ['inert', 'hidden'],
    })
    element.addEventListener('transitionend', update)
    return () => {
      cancelAnimationFrame(frame)
      resize.disconnect()
      mutation.disconnect()
      element.removeEventListener('transitionend', update)
    }
  }, [naming, view])

  const find = (target: EventTarget) =>
    stage.current && target instanceof Element
      ? partAt(target, stage.current)
      : null

  // While naming, a click names a part and never acts on real work. Controls
  // that only open and close something still work.
  const onClickCapture = (event: MouseEvent) => {
    if (!event.nativeEvent.isTrusted) return
    if (
      event.target instanceof Element &&
      event.target.closest('[data-demo-control]')
    )
      return
    // The template's agents are made up, so its buttons never act either.
    if (!naming && view === 'live') return
    const part = naming ? find(event.target) : null
    if (part) setSelected(part.id)
    const toggle =
      event.target instanceof Element &&
      event.target.closest('button[aria-expanded][aria-controls]')
    if (toggle) return
    event.preventDefault()
    event.stopPropagation()
  }
  const onPointerOver = (event: PointerEvent) => {
    if (naming) setHovered(find(event.target)?.id ?? null)
  }

  const choose = (id: string) => {
    setSelected(id)
    const box = boxes[id]
    const element = stage.current
    if (!box || !element) return
    window.scrollTo({
      top:
        element.getBoundingClientRect().top +
        window.scrollY +
        box.top -
        window.innerHeight / 3,
      behavior: 'smooth',
    })
  }

  const focusId = hovered ?? selected
  const focus = PARTS.find((part) => part.id === focusId)
  const detail = PARTS.find((part) => part.id === (selected ?? hovered))
  const outline = focus ? boxes[focus.id] : undefined

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <nav aria-label="Data" className="ds-segmented w-fit">
          {(['template', 'live'] as const).map((value) => (
            <Link
              key={value}
              href={value === 'live' ? '/demo?view=live' : '/demo'}
              aria-current={view === value ? 'page' : undefined}
              aria-pressed={view === value}
              role="button"
              className="ds-segment"
            >
              {value === 'live' ? 'Live data' : 'Template'}
            </Link>
          ))}
        </nav>
        <label className="text-fg flex items-center gap-2 text-sm">
          <Switch
            size="sm"
            checked={naming}
            onCheckedChange={(checked) => {
              setNaming(checked)
              setHovered(null)
              setSelected(null)
            }}
          />
          Name the parts
        </label>
        {naming ? (
          <p className="text-fg-muted text-xs">
            Buttons and links are off while parts are named.
          </p>
        ) : null}
      </div>
      <div
        className={cn(
          naming &&
            'grid gap-8 pb-64 lg:grid-cols-[minmax(0,1fr)_20rem] lg:pb-0'
        )}
      >
        <div className="relative min-w-0">
          <div
            ref={stage}
            onClickCapture={onClickCapture}
            onPointerOver={onPointerOver}
            onPointerLeave={() => setHovered(null)}
          >
            {children}
          </div>
          {naming ? (
            <div aria-hidden className="pointer-events-none absolute inset-0">
              {outline && focus ? (
                <span
                  className="border-info absolute rounded-md border-2"
                  style={{
                    top: outline.top - 4,
                    left: outline.left - 4,
                    width: outline.width + 8,
                    height: outline.height + 8,
                  }}
                >
                  <span className="bg-accent-solid text-on-tone absolute bottom-full left-3 mb-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap">
                    {focus.name}
                  </span>
                </span>
              ) : null}
              {PARTS.map((part) => {
                const box = boxes[part.id]
                return box ? (
                  <span
                    key={part.id}
                    data-part-number={part.id}
                    className="bg-accent-solid text-on-tone absolute flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] leading-none font-semibold tabular-nums"
                    style={{ top: box.top - 9, left: box.left - 10 }}
                  >
                    {NUMBERS.get(part.id)}
                  </span>
                ) : null
              })}
            </div>
          ) : null}
        </div>
        {naming ? (
          <aside aria-label="Parts of the live view" className="min-w-0">
            <div className="lg:sticky lg:top-6 lg:max-h-[calc(100svh-3rem)] lg:overflow-y-auto">
              <div
                className={cn(
                  'bg-card border-line z-10 max-h-60 overflow-y-auto border p-4',
                  'max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:border-x-0 max-lg:border-b-0',
                  'lg:sticky lg:top-0 lg:max-h-none lg:rounded-xl'
                )}
              >
                {detail ? (
                  <PartDetail part={detail} shown={Boolean(boxes[detail.id])} />
                ) : (
                  <p className="text-fg-muted text-sm">
                    Choose a part on the page or in the list to see what it
                    shows and why.
                  </p>
                )}
              </div>
              <div className="mt-5 space-y-5">
                {PART_GROUPS.map((group) => (
                  <section key={group.title}>
                    <h2 className="text-fg-muted mb-1 text-xs font-medium">
                      {group.title}
                    </h2>
                    <ul>
                      {group.parts.map((part) => (
                        <li key={part.id}>
                          <button
                            type="button"
                            aria-pressed={selected === part.id}
                            onClick={() => choose(part.id)}
                            onPointerEnter={() => setHovered(part.id)}
                            onPointerLeave={() => setHovered(null)}
                            className={cn(
                              'hover:bg-filled focus-visible:outline-info flex min-h-8 w-full items-baseline gap-2.5 rounded-lg px-2 py-1.5 text-left text-[13px] focus-visible:outline-2',
                              selected === part.id && 'bg-filled',
                              boxes[part.id] ? 'text-fg' : 'text-fg-muted'
                            )}
                          >
                            <span className="text-fg-muted w-5 shrink-0 text-right text-xs tabular-nums">
                              {NUMBERS.get(part.id)}
                            </span>
                            <span className="min-w-0 flex-1">{part.name}</span>
                            {boxes[part.id] ? null : (
                              <span className="shrink-0 text-xs">
                                {part.removed ? 'Removed' : 'Not shown'}
                              </span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </aside>
        ) : null}
      </div>
    </>
  )
}
