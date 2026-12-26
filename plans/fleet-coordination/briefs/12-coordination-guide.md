# Machine coordination guide

## Objective

A person can turn coordination on, understand what it does to a command, and turn it off. An agent knows how to write a message.

## Scope

Two pages in the documentation of the Projects project, written by the orchestrator after the trial has started. Read the merged code and the reports first.

## Requirements

**Guide: "Coordinate agents on shared machines"**

- What Off, Watch and On do, where the setting is, and the override for one machine
- What a waiting command prints, and why it always starts
- What to do when a command ended at its memory limit
- How to turn it off for one command
- The figures of the trial, and how to read them

**Reference: "Messages between agents"**

- The commands and the agent tool calls, with one example each
- Who can write to whom, the limits and the expiry
- How each tool receives messages

Update the pages that describe the heavy queue and the exit code 75.

## Constraints

Publish with the `docs.write` workflow. Do not add a documentation folder to the repository.

## Verification

- Run each command in the pages once.
- `docs.check` for the changed paths.

## Deliverables

Two published pages, and `reports/12-coordination-guide.md`.
