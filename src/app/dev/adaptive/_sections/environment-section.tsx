'use client'

import { useEffect, useState } from 'react'

import { useEnvironment } from '@/design-system/adaptive/environment/use-environment'
import { useSizeClass } from '@/design-system/adaptive/environment/use-size-class'

const ATTRIBUTES = [
  'data-size',
  'data-input',
  'data-display',
  'data-perf',
] as const

function useRootAttributes() {
  const [values, setValues] = useState<Record<string, string | null>>({})
  useEffect(() => {
    const root = document.documentElement
    const read = () =>
      setValues(
        Object.fromEntries(
          ATTRIBUTES.map((name) => [name, root.getAttribute(name)])
        )
      )
    read()
    const observer = new MutationObserver(read)
    observer.observe(root, {
      attributes: true,
      attributeFilter: [...ATTRIBUTES],
    })
    return () => observer.disconnect()
  }, [])
  return values
}

/** Live environment values and three boxes that use the adaptive variants. */
export function EnvironmentSection() {
  const size = useSizeClass()
  const environment = useEnvironment()
  const attributes = useRootAttributes()

  return (
    <section
      aria-labelledby="environment-heading"
      className="flex flex-col gap-4"
    >
      <h2 id="environment-heading" className="text-heading text-fg">
        Environment
      </h2>
      <dl
        data-slot="environment-values"
        className="bg-panel border-line rounded-card grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 border p-(--console-card-pad)"
      >
        <dt className="text-fg-muted">useSizeClass()</dt>
        <dd data-testid="hook-size">{size}</dd>
        <dt className="text-fg-muted">input</dt>
        <dd data-testid="hook-input">{environment.input}</dd>
        <dt className="text-fg-muted">display</dt>
        <dd data-testid="hook-display">{environment.display}</dd>
        <dt className="text-fg-muted">perf</dt>
        <dd data-testid="hook-perf">{environment.perf}</dd>
        <dt className="text-fg-muted">reduced motion</dt>
        <dd data-testid="hook-motion">{String(environment.reducedMotion)}</dd>
        {ATTRIBUTES.map((name) => (
          <div key={name} className="contents">
            <dt className="text-fg-muted">{`<html ${name}>`}</dt>
            <dd data-testid={`attr-${name}`}>{attributes[name] ?? '…'}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-3 sm:grid-cols-3">
        <VariantBox
          name="compact:"
          testId="variant-compact"
          className="compact:bg-raised compact:text-fg"
        >
          Raised on a phone
        </VariantBox>
        <VariantBox
          name="touch:"
          testId="variant-touch"
          className="touch:min-h-(--console-row-h-touch)"
        >
          Taller under a finger
        </VariantBox>
        <VariantBox
          name="lite:"
          testId="variant-lite"
          className="lite:bg-panel"
        >
          Opaque in the lite tier
        </VariantBox>
      </div>
    </section>
  )
}

function VariantBox({
  name,
  testId,
  className,
  children,
}: {
  name: string
  testId: string
  className: string
  children: React.ReactNode
}) {
  return (
    <div
      data-testid={testId}
      className={`border-line rounded-panel text-fg-muted min-h-(--console-row-h) border p-3 ${className}`}
    >
      <p className="text-fg font-medium">{name}</p>
      <p>{children}</p>
    </div>
  )
}
