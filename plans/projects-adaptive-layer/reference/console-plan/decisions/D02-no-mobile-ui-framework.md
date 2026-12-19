# Mobile UI frameworks

## Context
The owner asked whether Ionic, Framework7 or Konsta UI could give Console a native app feel.

## Decision
Adopt none of them. Keep Next.js App Router, React Server Components, Base UI and Console's tokens. Use those frameworks only as references for behaviour and measurements (row heights, sheet detents, back behaviour).

## Rationale
Ionic and Framework7 bring their own router, page stack and component tree, which conflict with the App Router and server components and would add hundreds of kilobytes of JavaScript for phones that can least afford it. Konsta UI is Tailwind-based but ships its own visual language, which fights the 876 apps theme. Base UI already provides Dialog, Drawer with snap points, Menu and Popover with the accessibility needed.

## Alternatives considered
Capacitor packaging for app stores: target users avoid installing apps; the PWA covers installation.

## Consequences
Native feel comes from this plan's own components, motion tokens and the checklist in Phase 1.
