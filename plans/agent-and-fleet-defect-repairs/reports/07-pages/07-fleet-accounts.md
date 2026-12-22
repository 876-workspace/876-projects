Target: new page. No existing page found for this subject.
Unit key: `concept:sdk/fleet-accounts`. Kind: `concept`.
Summary: One row per provider account across machines, and which usage reading that row shows.

# Fleet accounts

An account is one provider sign-in, however many machines use it. Fleet status, the server's fleet view, the fleet context, the MCP fleet text, the queue page and the daemon all group accounts by one rule, so each account is listed once.

## When two entries are one account

- Their references are the same.
- One is the 12 character short form of the other's full reference, and only one full reference starts with it.
- An entry with no plan, reading or reader is an install that is not linked. It shows once, under the one account with its provider and label.

Two accounts with different full references are never joined because their labels match.

The short reference also works when moving a waiting request to an account, with `eight76 accounts keepalive <account>` and when a refusal is matched to a worker.

## Which reading is shown

The newest reading of each limit window wins. A newer reading that failed does not hide an older one that succeeded and is still fresh, so a failed read on one machine does not replace a good one from another.

A joined account is disabled only when every entry is disabled. Otherwise it is suspended if any entry is suspended, exhausted if any is exhausted, and active if none is.

## Read it

```sh
eight76 fleet status [--local] [--json]
```

## Sources

- `sdk/src/account-identity.ts`
- `sdk/src/machines.ts`
- `apps/api/src/modules/delivery/delivery.usage.ts`
- `apps/api/src/modules/execution-requests/execution-request.service.ts`
- `cli/src/daemon/accounts-keepalive-command.ts`
- `mcp/src/fleet.ts`
