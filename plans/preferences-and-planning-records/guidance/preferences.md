# Preference texts (prose preferences, kind `preference`)

Seeded by Phase 03a into the `preferences` array of `sdk/src/guidance/seed.ts`, at organization scope like the existing `preferences/phase-naming`. Each entry is `{ slug, name, summary, rules }`. Cards are summary + rules (≤ 120 words each; all below are within the limit). Install exactly.

## `preferences/phase-naming` (replaces the existing entry)

- name: `Phase naming`
- summary: `Name plan phases "Phase 1", "Phase 2", and so on; child Briefs of a phase are "Phase 1a", "Phase 1b".`
- rules:
  - `Display names for phases are "Phase 1", "Phase 2", …; child Briefs add a letter: "Phase 1a".`
  - `Never use M1, A1, AA1, MA1 or similar identifiers as display names.`
  - `In a planning folder, phase files are NN-slug.md (two digits), child Brief files NNa-slug.md, reports <brief file name>-report.md and decisions Dnn-slug.md.`

## `preferences/titles`

- name: `Titles`
- summary: `Titles say the outcome in plain words, in sentence case, without ticket keys or prefixes.`
- rules:
  - `Start with what will be true when the work is done, for example "Workers receive guidance for their model".`
  - `Use sentence case and no trailing period.`
  - `Do not put issue keys, phase numbers, model names or tags in titles; they are shown separately.`
  - `Name Runs after their outcome, never "Run 1".`

## `preferences/writing-style`

- name: `Writing style`
- summary: `Write plainly and precisely: short sentences, concrete names, no filler. The reader may be a person or a less capable model.`
- rules:
  - `Prefer exact names (files, functions, fields, commands) over descriptions of them.`
  - `State each fact once, where it belongs, and link to it elsewhere.`
  - `Mark anything not verified as unverified.`
  - `Omit sections that do not apply instead of filling them.`

## `preferences/brief-detail`

- name: `Plan and Brief detail`
- summary: `Plans and Briefs carry every design choice, contract, decision and answered question, so a worker never has to rediscover or guess them.`
- rules:
  - `A Plan lets someone with none of your context carry out the delivery.`
  - `Record each choice as a Decision and cite it in every Brief it binds.`
  - `Small Briefs are for less capable models: name every file and function, give exact code shapes and text, and end every step with a command that proves it done.`
  - `Never leave a design question open in a Brief; answer it or move it out of the Brief.`
