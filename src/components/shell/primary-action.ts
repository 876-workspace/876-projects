'use client'

import { useLayoutEffect, useSyncExternalStore } from 'react'

type PrimaryAction = { label: string; onPress: () => void } | null
let current: { token: symbol; action: PrimaryAction } | undefined
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const snapshot = () => current
const serverSnapshot = () => undefined

export function usePrimaryAction() {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot)
}

/** null hides the shell action; unmount restores the next page's action. */
export function useRegisterPrimaryAction(action: PrimaryAction) {
  useLayoutEffect(() => {
    const token = Symbol('primary-action')
    current = { token, action }
    listeners.forEach((listener) => listener())
    return () => {
      if (current?.token === token) {
        current = undefined
        listeners.forEach((listener) => listener())
      }
    }
  }, [action])
}
