Target: software overview page of `sdk` (create it, or update it if the documentation check finds one).
Unit key: `overview:sdk/overview`. Kind: `overview`.
Summary: The publishable client and shared contracts of 876 Projects.

# 876 Projects SDK

## In plain words

`@876/projects` is the client for the Projects API and the home of the contracts and rules that more than one app needs.

## Who uses it

The API, the web app, the command line tool, the MCP server and outside clients.

## What it does

- Calls the API, including `agentSessions.live`.
- Holds the live view projection, the account grouping rule and the plan folder parser.

## What it is made of

These are the main parts. It is not a full list.

| Part                                        | Role                                                             |
| ------------------------------------------- | ---------------------------------------------------------------- |
| `src/live-view.ts`                          | The tree of running agents                                       |
| `src/account-identity.ts`                   | Which fleet entries are one account                              |
| `src/planning-folder.ts`                    | Reads plan folders, including `Held:` lines and the plan summary |
| `src/contracts.ts`, `src/delivery-enums.ts` | Shared types, including the `held` step status                   |
| `src/shared/core/modules.ts`                | The module registry, built from the product's module list        |

## What it depends on

The Projects API at run time. Nothing from the other packages in this repository.

## Sources

- `sdk/package.json`
- `sdk/src/`
