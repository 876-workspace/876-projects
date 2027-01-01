# Defects and gaps seen in Phase 5

None of these is repaired here. Each was read in the code; none was run.

| Where | What is wrong, and who notices | What should happen | Sure |
| --- | --- | --- | --- |
| `cli/src/daemon/command-channel.ts:375` | A draining machine reads no command at all, so a cancel sent from elsewhere waits until the drain ends or the command expires. The person who wants a worker stopped on that machine notices. | Refuse starts and jobs while draining, and still carry out a cancel. | High |
| `cli/src/daemon/command-channel.ts:422` | A resume is launched first and acknowledged after. When the acknowledgement fails, the next poll launches it again. | Acknowledge first, as starts, jobs and cancels do. | Medium: `launchResume` may have a guard of its own further down. Not confirmed; a test that fails the first acknowledgement would settle it. |
| `cli/src/runtimes/rex-forwarder.ts:513`, `stopWorker` | For a cancel, a failed close of the Rex block is logged and the worker is still reported as ended. The process can go on while Projects shows it as stopped. | Report the end only after the block closed, as `max-runtime` does now. | Medium |
| `cli/src/runtimes/rex-forwarder.ts:675`, `deadlines` | The first deadline of an execution is kept for every later attempt. An attempt restarted or resumed after `max-runtime` is stopped at once. Launches of the recipe path now have deadlines too. | Give a restart a new deadline, or refuse it with the reason. | Medium: keeping the first deadline is written down as intended for a retry. |
| `cli/src/daemon/engine.ts:2119` and `:2204` | A queued local process launch treats an `--after` worker that failed as finished and starts. A recipe launch now stops in that case. | One rule for both. | High |
