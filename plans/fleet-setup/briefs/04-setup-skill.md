# Setup skill for first-time users

Issue: PROJ-294
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Decisions: D01, D04 in `plans/fleet-setup/decisions/`. Phases 1 to 3 here are done; read their reports.

Read `AGENTS.md`, `.agents/skills/delegation/SKILL.md` (format example) and `CONTRIBUTING.md`.

## Objective

`.agents/skills/876-setup/SKILL.md` tells an agent how to set up 876 Projects for a person, in order, using the
commands from Phases 1 to 3.

## Content

1. When to use it: a person asks to set up or repair 876 Projects on their machines.
2. Steps, each with the command, what success looks like and what to do on a gap:
   connect; `eight76 setup --yes --json` on this machine; repeat on each other machine the person names
   (over SSH where they allow it, otherwise give them the commands); read gaps and fill them with
   `eight76 machine report --stdin` or the harness installation tool, never by reformatting command output;
   ask the person which installs share a subscription (`eight76 accounts link`) and which plans have lapsed
   (`eight76 accounts disable`); `eight76 setup check`; confirm no `Setup check` Issue remains; install the
   daemon.
3. Rules: never read token files; never put emails, tokens or private paths in records or issues; cheapest
   model checks only.
4. Standing approval (D04): file issues on `raheemja/876-projects` for 876 Projects defects found during
   setup, after searching open issues, using `.github/ISSUE_TEMPLATE/`; open pull requests only when the
   person asks.
5. Finish: a short summary to the person of machines, harnesses, subscriptions and gaps left.

Keep it under 150 lines, plain words, commands in code blocks. Register it wherever the repository lists
skills, and run `pnpm check:instructions`.

## Verification

`pnpm check:instructions` passes. Report the result.

## Deliverables

The skill, any index entry, and the Execution Report.
