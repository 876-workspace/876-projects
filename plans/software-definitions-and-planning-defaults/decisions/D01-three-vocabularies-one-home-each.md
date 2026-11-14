---
id: D01
status: accepted
date: 2026-11-13
---

# D01: Three vocabularies, and a term lives in exactly one

## Context

The owner asked how an application is broken down and whether an algorithm is "a project, a process, a system, a module, a feature or a subsystem". The question exists because the same words are used for work, for software and for documentation pages. Today the work terms are in `sdk/src/vocabulary.ts`, the software kinds in `sdk/src/software-vocabulary.ts`, and the page kinds in `sdk/src/docs-templates.ts`, but nothing states the boundary, and `softwareVocabulary.application.notToBeConfusedWith: ['Project']` is the only cross-reference.

## Decision

- **Work** terms say what people and agents are doing: Project, Goal, Issue, Plan, Cycle, Run, Step, Execution, Brief, Report, Verification, Decision.
- **Software** terms say what the application is made of: the fifteen Software Entity kinds (D02).
- **Page** terms say which documentation page describes an entity: the Docs unit kinds (D04).
- A term belongs to one vocabulary. A Project, Goal, Issue or Plan is never a Software Entity; an Application is never a work item. Work links to software through `SoftwareEntityLink` and Decision references.
- Words people use that are in none of the three (system, process, algorithm, milestone, product, platform) are translated by the table in `guidance/definitions.md` §2 and are never stored.
- One generated document lists all three vocabularies and the translation table: `docs/projects/software-vocabulary.md`, generated from the SDK by the same script that generates `terminology.md`.

## Why

Every confusion in the owner's question is a word crossing from one vocabulary into another. Stating the boundary once, in generated text that agents receive, removes the question.

## Rejected

- One merged glossary with no boundary: it is what exists informally today and it produced the question.
- Making Project a kind on the Software map: a Project is a container of work with a lead, health and Issues; it has none of the properties of software.
