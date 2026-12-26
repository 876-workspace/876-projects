'use client'

import * as React from 'react'
import { useFormStatus } from 'react-dom'

import { Button } from './button'

/**
 * The submit button of a form that runs a server action. It shows the loading
 * ring and ignores further clicks while the action runs.
 */
export function ActionSubmitButton(
  props: Omit<React.ComponentProps<typeof Button>, 'loading' | 'type'>
) {
  const { pending } = useFormStatus()
  return <Button {...props} type="submit" loading={pending} />
}
