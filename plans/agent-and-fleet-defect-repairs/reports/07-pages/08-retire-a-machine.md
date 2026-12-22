Target: new page. No existing page found for this subject.
Unit key: `how-to:cli/retire-a-machine`. Kind: `how-to`.
Summary: Remove a machine from the fleet while keeping the record of the work it did.

# Retire a machine

Retire a machine that will not run agents again.

```sh
eight76 fleet retire <machine>
```

Name the machine by id or label. A label that matches more than one machine is refused, so use the id.

## What happens

- The machine is marked retired and drained, and takes no new work.
- Its enrollment is revoked, and it can't enroll again under the same machine id.
- Any usage collection it was holding is released.
- It no longer appears in fleet status, the board, account lists, the fleet context or the text shown at session start.
- History still names it.

The command line has no command that reverses this. To stop new work for a while instead, drain the machine:

```sh
eight76 fleet drain <machine> [--off]
```

## Sources

- `cli/src/daemon/fleet-command.ts`
- `apps/api/src/modules/delivery/delivery.machine-repository.ts` (`retireMachine`)
- `apps/api/src/modules/delivery/delivery.machine-service.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.retired-machine.test.ts`
