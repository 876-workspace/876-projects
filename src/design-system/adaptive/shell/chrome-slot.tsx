'use client'

import * as React from 'react'

/** One page's declaration, kept with the element that places it in the page. */
type Declaration<T> = {
  key: symbol
  value: T
  anchor: React.RefObject<Element | null>
  /** Mount order, for anchors that are not in the document. */
  order: number
}

type Publish<T> = (
  key: symbol,
  value: T | null,
  anchor: React.RefObject<Element | null>
) => void

/**
 * Orders declarations outermost first: by where their anchors stand in the
 * document (a nested layout's page comes after its layout's own header), and
 * by mount order when an anchor is missing. Mount order alone is not enough:
 * on first load a child's effects run before its layout's.
 */
export function orderDeclarations<T>(
  declarations: readonly Declaration<T>[]
): Declaration<T>[] {
  return [...declarations].sort((left, right) => {
    const a = left.anchor.current
    const b = right.anchor.current
    if (a && b && a !== b && a.isConnected && b.isConnected) {
      const position = a.compareDocumentPosition(b)
      if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1
      if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1
    }
    return left.order - right.order
  })
}

/**
 * A slot of the phone chrome that pages fill by declaring a value while they
 * are mounted (the top bar's title and back, the page's actions). Every
 * declaration is kept; readers get them outermost first and pick the
 * innermost, or merge them.
 */
export function createChromeSlot<T>(
  name: string,
  equal: (a: T, b: T) => boolean = Object.is
) {
  const ValuesContext = React.createContext<readonly T[]>([])
  const PublishContext = React.createContext<Publish<T> | null>(null)
  let counter = 0

  function Provider({ children }: { children: React.ReactNode }) {
    const [declarations, setDeclarations] = React.useState<
      readonly Declaration<T>[]
    >([])
    const publish = React.useCallback<Publish<T>>((key, value, anchor) => {
      setDeclarations((current) => {
        const index = current.findIndex((entry) => entry.key === key)
        if (value === null)
          return index === -1
            ? current
            : current.filter((entry) => entry.key !== key)
        if (index === -1) {
          counter += 1
          return [...current, { key, value, anchor, order: counter }]
        }
        if (equal(current[index]!.value, value)) return current
        const next = [...current]
        next[index] = { ...current[index]!, value }
        return next
      })
    }, [])
    const values = React.useMemo(
      () => orderDeclarations(declarations).map((entry) => entry.value),
      [declarations]
    )
    return (
      <PublishContext.Provider value={publish}>
        <ValuesContext.Provider value={values}>
          {children}
        </ValuesContext.Provider>
      </PublishContext.Provider>
    )
  }
  Provider.displayName = `${name}Provider`

  /** Every declaration, outermost first. */
  function useDeclarations(): readonly T[] {
    return React.useContext(ValuesContext)
  }

  /**
   * Declares `value` while the caller is mounted; `null` declares nothing.
   * `anchor` is an element the caller renders where it stands in the page.
   * Without a provider (unit tests, a gallery fixture without one) it does
   * nothing.
   */
  function useDeclare(
    value: T | null,
    anchor: React.RefObject<Element | null>
  ) {
    const publish = React.useContext(PublishContext)
    const [key] = React.useState(() => Symbol(name))
    React.useEffect(() => {
      publish?.(key, value, anchor)
    })
    React.useEffect(() => {
      if (!publish) return
      return () => publish(key, null, anchor)
    }, [publish, key, anchor])
  }

  return { Provider, useDeclarations, useDeclare }
}
