// local UI — shared UI package (shadcn/ui base-vega + design tokens).
//
// Components are exposed as subpath exports; import them directly, e.g.
//   import { Button } from '@/components/ui/components/button'
//   import { Card, CardHeader } from '@/components/ui/components/card'
//
// This barrel re-exports the shared utilities and hooks that are not
// component-scoped.
export * from './lib/utils.js'
export * from './hooks/use-mobile.js'
