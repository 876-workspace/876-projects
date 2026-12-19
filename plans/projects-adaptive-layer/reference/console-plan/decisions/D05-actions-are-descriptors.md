# Page actions are serializable descriptors

## Context
`ResourceToolbar` takes closures (`onPrimaryAction`, `DropdownAction.onClick`) and presentation flags (`primaryIconOnly`, `mobilePrimary`, `variant`, `desktopActions`).

## Decision
```ts
type PageAction = {
  id: string; label: string; icon?: ActionIconKey
  placement: 'primary' | 'secondary' | 'overflow'
  tone?: 'default' | 'destructive'; disabled?: boolean; disabledReason?: string
  separatorBefore?: boolean
} & ({ kind: 'link'; href: string } | { kind: 'command'; command: string; args?: JsonValue } | { kind: 'overlay'; overlay: string })
```
Server components build the array after permission checks. Command handlers register on the client with `useActionCommands({ 'users.refresh': () => … })`. `PageHeader` places them: desktop shows primary and secondary as buttons and overflow in `⋯`; compact puts primary and overflow in the top-bar actions capsule and secondary actions in the Display sheet. Built-in commands: `refresh` (router refresh).

## Rationale
Server pages can declare actions; one definition renders everywhere; adding a placement never adds a prop.

## Alternatives considered
Keep closures: forces pages to be client components.

## Consequences
Endpoints keep enforcing permission; hiding an action is not authorization. `DropdownAction` and `FloatingActions` are deleted at the end of Phase 8.
