# Compound components before configuration objects

## Context
The draft proposed a `ResourceCollectionDefinition<T>` config object with render functions.

## Decision
`PageHeader`, `ResourceList` and `RecordDetail` are compound components with slots (`ResourceList.Root/Header/Controls/Body/Footer`). Phone rows are passed as a client component reference plus serializable data, never as closures from a server component. A configuration helper may come only after three pages share an observed shape.

## Rationale
Functions cannot cross the server-client boundary; config objects grow into prop bags.

## Alternatives considered
Config object first: rejected for the reasons above.

## Consequences
Pages stay readable and server-rendered; the vocabulary is small and lintable.
