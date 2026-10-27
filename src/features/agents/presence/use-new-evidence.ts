import { useEffect, useRef, useState } from 'react'

/** Animate only evidence observed after the initial snapshot. */
export function useNewEvidence(keys: string[]) {
  const previous = useRef(new Set(keys))
  const [added, setAdded] = useState<Set<string>>(() => new Set())
  const signature = JSON.stringify(keys)
  useEffect(() => {
    const next: string[] = JSON.parse(signature)
    const fresh = next.filter((key) => !previous.current.has(key))
    previous.current = new Set(next)
    if (fresh.length) setAdded(new Set(fresh))
  }, [signature])
  return added
}
