'use client'

import * as React from 'react'

import { Button } from './button'

/**
 * The submit button of a form the browser posts itself (`method="post"` with a
 * URL). No React state knows such a submit is running, so the button listens
 * for it, then shows the loading ring and ignores further clicks until the
 * next page replaces it.
 */
export function PostSubmitButton(
  props: Omit<React.ComponentProps<typeof Button>, 'loading' | 'type' | 'ref'>
) {
  const ref = React.useRef<HTMLButtonElement>(null)
  const [posting, setPosting] = React.useState(false)

  React.useEffect(() => {
    const button = ref.current
    const form = button?.form
    if (!form) return
    const onSubmit = (event: SubmitEvent) => {
      if (!event.defaultPrevented && event.submitter === button)
        setPosting(true)
    }
    // Coming back to a cached page must give the button back.
    const onPageShow = () => setPosting(false)
    form.addEventListener('submit', onSubmit)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      form.removeEventListener('submit', onSubmit)
      window.removeEventListener('pageshow', onPageShow)
    }
  }, [])

  return <Button {...props} ref={ref} type="submit" loading={posting} />
}
