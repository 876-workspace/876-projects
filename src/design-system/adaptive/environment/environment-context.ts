'use client'

import { createContext } from 'react'

import type { InitialEnvironment } from './types'

/** The server's hint; `null` outside an `EnvironmentProvider`. */
export const EnvironmentInitialContext =
  createContext<InitialEnvironment | null>(null)
