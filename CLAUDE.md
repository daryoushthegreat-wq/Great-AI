# CLAUDE.md — Great-AI Codebase Guide

## Project Overview

Great-AI is a clinical decision support toolkit providing async TypeScript functions for medical research, drug interaction checking, lab result interpretation, and clinical report generation. The codebase is in early development — all tool functions have defined interfaces and input validation but contain stub implementations pending core logic.

## Environment

Read this before running commands or reaching for the network. Each item below cost a
wasted tool call in an earlier session.

**Every API this toolkit targets is unreachable from the sandbox.** These hosts return
`EGRESS_BLOCKED`, so do not try them to "check the shape" of a response:
`eutils.ncbi.nlm.nih.gov`, `www.ebi.ac.uk` (Europe PMC), `api.fda.gov`, `rxnav.nlm.nih.gov`,
plus `docs.typesafe.ai` and `unpkg.com`. Write parsers against `src/__fixtures__/` instead;
`npm run capture:fixtures` records those fixtures in an environment that does have access.

**`@typesafe-ai/sdk` ships no `.d.ts`.** Its contract lives in
`node_modules/@typesafe-ai/sdk/dist/index.d.cts` (and `.d.mts`) — globbing for `*.d.ts`
finds nothing. The one non-obvious term: `ScoreResponse.score` is documented as the
"expected score, which may fall between integer rubric levels", so it can be `1.7`.
Round and clamp before using it to index `LAB_SEVERITY_LABELS`; indexing directly
yields `undefined` typed as `LabSeverity`.

**Two command shapes that lie about success:**
- `npx tsc --noEmit | head -30; echo "exit: $?"` reports `exit: 0` on a real type error,
  because `$?` is `head`'s status. Read the output, not the code, or drop the pipe.
- `node --test dist/` fails with `MODULE_NOT_FOUND` — it treats the directory as an entry
  point. The `test` script uses `node --test "dist/**/*.test.js"`; keep the glob.

## Repository Structure

```
Great-AI/
├── src/
│   ├── tools.ts          # All tool function implementations (primary source)
│   ├── tools.test.ts     # Test suite (node:test)
│   ├── guideline_questions.ts     # Jev question wording, criteria and thresholds
│   ├── guideline_ranking.ts       # Pure decision layer over Jev's judgments
│   ├── guideline_ranking.test.ts  # Truth-table coverage, no network or API key
│   ├── guideline_corpus.ts        # zod-validated loader for openly licensed corpora
│   ├── guideline_corpus.test.ts
│   ├── guideline_routing.ts       # Deterministic situation -> recommendation routing
│   ├── guideline_routing.test.ts
│   └── __fixtures__/     # Captured API responses (created by capture:fixtures)
│       └── guidelines/   # Guideline corpora; citation metadata, never passage text
├── scripts/
│   ├── capture-fixtures.mjs  # Run once with network access to record fixtures
│   ├── build-site.mjs        # npm run build:site -> site/index.html (gitignored)
│   └── site-template.html    # Page shell; data is injected from the validated corpora
├── .claude/
│   ├── settings.json         # Registers the SessionStart hook
│   └── hooks/session-start.sh  # Installs the pinned plugins below when CLAUDE_CODE_REMOTE=true
├── .claude-plugin/
│   └── marketplace.json      # Repo-local marketplace; every third-party plugin pinned to a reviewed sha
├── dist/                 # tsc output, gitignored; tests run from here
├── tsconfig.json
├── package.json
├── .gitignore
└── CLAUDE.md             # This file
```

## Technology Stack

- **Language:** TypeScript (>=4.0.0)
- **Runtime:** Node.js
- **Dependencies:**
  - `@typesafe-ai/sdk` (^0.6.0) — System One judgments; used by `lab_interpreter`
  - `zod` (>=3.0.0) — schema validation (intended for API response validation)
  - `node-fetch` (>=2.6.0) — declared but unused; Node 18+ has a global `fetch`
  - `typescript` (>=4.0.0) — compiler
  - `@types/node` (dev) — required; `tsconfig` sets `"types": ["node"]`

`tsconfig.json`, `.gitignore` and npm scripts are configured, and `npm install` works.
The unpublished `testing@^0.4.0` dependency was removed — it had been failing the install
for the whole project, which also prevented `@typesafe-ai/sdk` from ever being installed.

Tests use `node:test`, built into Node; there is no separate test framework dependency.

## Source Code: `src/tools.ts`

The single source file exports nine named async tool functions, plus the
`may_quote_passage` / `classify_licence` licence helpers. All tools validate input first:

```typescript
async function tool_name(param: string): Promise<Result> {
    if (!param) throw new Error('Descriptive validation message');
    try {
        // ...
    } catch (error) {
        console.error('Tool name error:', error);
        throw error;
    }
}
```

Tools awaiting an implementation throw `NotImplementedError` rather than returning
`undefined` — a caller must not be able to read "not built yet" as "nothing found".

### Tool Functions

This table is checked against the export block in `src/tools.ts` by a test in
`src/tools.test.ts`; if you add, remove or rename a tool, the suite fails until the table
matches. Keep the function name in the first column as `` `name` ``.

| Function | Parameters | Returns | Purpose |
|---|---|---|---|
| `pubmed_search` | `query: string` | `PubMedArticle[]` | Search PubMed medical literature |
| `guideline_search` | `topic: string` | `Guideline[]` | Search clinical practice guidelines (citations only, no full text) |
| `guideline_answer_search` | `question: string` | `GuidelineAnswer` | Answer a question from open sources, returning cited verbatim passages |
| `drug_label_lookup` | `drug: string` | `DrugLabel` | Look up regulator-approved drug labelling (openFDA / DailyMed) |
| `drug_interaction_check` | `drugs: string[]` (min 2) | `InteractionReport` | Check interactions between drugs |
| `clinical_calculator` | `formula: string, values: CalculatorValues` | `CalculatorResult` | Perform clinical formula calculations |
| `lab_interpreter` | `results: LabResult[]` | `LabInterpretation[]` | Interpret laboratory test results |
| `generate_clinical_report` | `data: Record<string, unknown>` | `string` | Generate structured clinical reports |
| `generate_pptx` | `content: Record<string, unknown>` | `Uint8Array` | Generate PowerPoint presentations |

Every function is `async`, so each `Returns` entry above is wrapped in a `Promise`.

The parameter and return types are exported alongside the functions, so a caller can name
what it passes:

```typescript
export type ClinicalFormula = 'bmi' | 'bsa_mosteller' | 'map' | 'cockcroft_gault'
                            | 'anion_gap' | 'corrected_calcium';
export type CalculatorValues = Record<string, number | string | undefined>;
export interface CalculatorResult { formula: ClinicalFormula; label: string; value: number;
                                    unit: string; inputs: Record<string, number | string>; }

export interface LabResult { test: string; value: number; unit: string;
                             referenceLow?: number; referenceHigh?: number; }
export type LabSeverity = 'normal' | 'mildly_abnormal' | 'moderately_abnormal' | 'critical';
export interface LabInterpretation { test: string; value: number; unit: string;
                                     severity: LabSeverity; confidence: number;
                                     probabilities: Record<LabSeverity, number>; }
```

`referenceLow` and `referenceHigh` are optional, which is what Known Issue 1 below is about:
with neither supplied, `lab_interpreter` asks the model to judge against a range it inferred.

All functions are exported as named exports at the bottom of the file.

## Guideline Answering: `guideline_questions.ts` + `guideline_ranking.ts`

`guideline_answer_search` is extractive, not generative. Nothing writes clinical prose: the
answer is the source's own passage, or, where the licence forbids reproducing it, the citation
and the source's own recommendation id and evidence grade.

Two paths, split by licence rather than by quality:

- **Open or non-commercial sources** (`classify_licence` returns `'open'` / `'non-commercial'`)
  may be sent for machine processing, so `build_ranking_questions` asks Jev one judgment per
  passage — does it state a drug choice, does its population match, how directly does it answer
  — and `rank_guideline_passages` maps those answers to a decision in code.
- **Restricted sources** (ADA Standards of Care, most society guidance) may not be reproduced
  *or* text-mined, so no passage reaches a model. `select_restricted_citations` matches on the
  corpus's own comorbidity tags, deterministically, and returns citations only.

Conventions for this pair:

- All question wording, criteria and thresholds live in `guideline_questions.ts`. Edits to how
  a judgment is phrased belong there, not at a call site.
- `guideline_ranking.ts` holds the truth table. Jev makes judgments; code makes decisions.
  Every combination of answers lands on an outcome, including the 0.3-0.7 band, which is
  `unsettled` rather than rounded to a yes or a no.
- A `Choice` or `Score` always returns something, so the set-level companion Noul
  (`ANY_CANDIDATE_QUESTION_ID`) is what lets code answer "nothing fits". A no there overrides
  the individual passage decisions.
- Restricted fixtures under `src/__fixtures__/guidelines/` (`ada-2026-t2d.json`) carry
  recommendation ids, evidence grades as stated, page ranges and our own `topic` labels for
  routing. They carry no guideline prose, and a test fails if any is pasted in. Do not render
  a `topic` string as the guideline's wording.
- Open fixtures (`vadod-2023-t2d.json`) carry the issuer's recommendation text verbatim and
  load through `parse_open_guideline_corpus`, which refuses a restricted licence and any
  strength not on the issuer's own `strengthScale`. Copy text by script from the source,
  never by hand, and record in `licenceBasis` whatever about the licence is inferred rather
  than stated. VA/DoD is treated as a US federal work because the document carries no
  copyright notice; that is an inference, and the fixture says so.

## Claude Code Plugins

Plugins install only from this repo's own marketplace, `.claude-plugin/marketplace.json`,
never from a marketplace that tracks an author's default branch. Each entry pins a commit `sha`
whose contents were reviewed before pinning, so an upstream push changes nothing until someone
reviews the new commit and changes the sha here.

| Plugin | Upstream | Pinned |
|---|---|---|
| `typesafe@great-ai` | typesafe-ai/skills | `302eea6` (v0.6.2) |
| `automation-recommender@great-ai` | anthropics/claude-plugins-official `plugins/claude-code-setup` | `0fbfda5` (v1.0.0) |

`claude-code-setup` is renamed because a third-party marketplace may not publish a `claude-`
name; its skill is `automation-recommender:claude-automation-recommender`.

To update a plugin: diff the new upstream commit against the pinned one, read every changed
file (above all any new `hooks/`, `.mcp.json`, scripts or `commands/`), then change the sha and
version in one commit and run `claude plugin validate .`.

## Skills and Commands

Skills load on their own when a task matches. Type the command to force one. Only the first
table is pinned by this repo. The others come from Claude Code itself or from the account's
synced skills, so they can change or disappear without a commit here. If one does not respond,
ask Claude to list the skills available in the session. Snapshot taken 2026-12-17.

**Project plugins (pinned, installed by the SessionStart hook)**

| Command | Use when |
|---|---|
| `/typesafe:typesafe-ai` | Building, reviewing or debugging TypeSafe/Jev questions, state or thresholds |
| `/automation-recommender:claude-automation-recommender` | Asking which hooks, skills, MCP servers or subagents this repo should use |

**Built into Claude Code**

| Command | Use when |
|---|---|
| `/code-review` | Reviewing the current diff or a PR for bugs (`--fix` applies, `--comment` posts) |
| `/security-review` | Security review of the pending changes on this branch |
| `/simplify` | Cleaning up changed code for reuse and simplicity (not bug hunting) |
| `/run` | Launching the app or site to see a change working |
| `/init` | Regenerating a CLAUDE.md from scratch (this file is hand-maintained; avoid) |
| `/loop` | Repeating a prompt on an interval, e.g. `/loop 30m npm test` |
| `/claude-api` | Anything that calls the Claude API or Anthropic SDK |
| `/dataviz` | Any chart, graph or dashboard |
| `/update-config` | settings.json changes: permissions, hooks, env vars |
| `/fewer-permission-prompts` | Allow-listing read-only commands that keep prompting |
| `/session-start-hook` | Creating or changing `.claude/hooks/session-start.sh` |
| `/plugin-authoring` | Building a mod: theme, status line, slash command, tool hook |
| `/keybindings-help` | Changing keyboard shortcuts |
| `/artifact-design` | Before publishing any Artifact page |
| `/artifact-diagramming` | Diagrams inside an Artifact |
| `/artifact-capabilities` | An Artifact that needs live data, shared state or file storage |

**Anthropic skills synced to the account**

| Command | Use when |
|---|---|
| `/anthropic-skills:pdf` | Reading, filling, merging or creating PDFs |
| `/anthropic-skills:docx` | Word files |
| `/anthropic-skills:xlsx` | Excel/CSV files as the deliverable |
| `/anthropic-skills:pptx` | PowerPoint files (compare `generate_pptx` in `tools.ts`) |
| `/anthropic-skills:docs` | Shareable, editable documents (not a file format) |
| `/anthropic-skills:google-workspace` | Creating or editing Google Docs, Sheets or Slides |
| `/anthropic-skills:deep-research` | Multi-source research report, e.g. a guideline landscape |
| `/anthropic-skills:skill-creator` | Writing or testing a new skill |
| `/anthropic-skills:artifact-emulator` | Checking how a published page looks |
| `/anthropic-skills:import-memory` | Importing memory from another assistant |
| `/anthropic-skills:morning` | Morning brief |
| `/anthropic-skills:built-in-browser`, `/anthropic-skills:chrome-browser`, `/anthropic-skills:computer-use` | Desktop app only: browsing or controlling your computer |
| `/anthropic-skills:iphone-widget-builder`, `/anthropic-skills:android-widget-builder` | Claude app Home Screen widgets |

**Your own synced skills**

| Command | Use when |
|---|---|
| `/anthropic-skills:human` | Making text read human at the structural level |
| `/anthropic-skills:write-like-a-human` | Removing AI-writing tells from prose |
| `/anthropic-skills:self-assessment` | Claude Code skill quiz and learning path |

**Not a skill:** the Coding Guidelines below are always on in this repo. To stress them on a
task, say "follow the Coding Guidelines in CLAUDE.md".

## Coding Guidelines

Copied verbatim (headings demoted one level) from the `karpathy-guidelines` skill in
[forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills)
at commit `2c606141936f1eeef17fa3043a72095b4765b9c2`, declared MIT. That plugin was text only,
so it is inlined here instead of installed from a repo that tracks its author's latest push.

Behavioral guidelines to reduce common LLM coding mistakes, derived from [Andrej Karpathy's observations](https://x.com/karpathy/status/2015883857489522876) on LLM coding pitfalls.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

## Conventions

### Naming
- Functions use `snake_case` (medical/clinical domain convention)
- Error messages are descriptive and include what was missing: `'Query is required for PubMed search.'`

### Error Handling
Every function validates its input first, then wraps logic in try-catch. The catch block logs to `console.error` and re-throws. **Do not swallow errors.**

### Type Annotations
All tools are fully typed. Use `zod` for runtime validation of external API responses
once it is installable — validating at the boundary means a changed upstream field fails
loudly with a path, instead of the tool silently returning nothing.

### Clinical Safety
Calculations, reference ranges and interaction severities come from code or from the
source record. They are never inferred by a model. AI judgment is confined to semantic
steps — ranking retrieved passages, matching a drug against label prose — and anything
uncertain is surfaced as such rather than resolved by guessing.

### Exports
All functions are exported as named exports at the end of `tools.ts`. Add new functions to the export block.

## Test File: `src/tools.test.ts`

Real suite, run with `npm test` (compiles, then runs Node's built-in test runner).

- Import functions directly: `import { pubmed_search } from './tools.js';` — the `.js`
  extension is required under `NodeNext` module resolution, even from a `.ts` file.
- Uses `node:test` + `node:assert/strict`, not Jest. Nothing to install.
- Cover input validation errors, successful outputs, and edge cases.
- Parser tests should run against `src/__fixtures__/` rather than live network calls, so
  the suite stays deterministic and works in CI.
- The `CLAUDE.md stays in sync with the code` suite reads this file and `src/tools.ts` and
  fails if the Tool Functions table drifts from the export block. It resolves the repo root
  as `path.resolve(__dirname, '..')` from `dist/`, so it does not depend on the shell's cwd.

## Development Setup

```bash
npm run build             # tsc -> dist/
npm run typecheck         # tsc --noEmit
npm test                  # build, then node --test on the compiled suite
npm run capture:fixtures  # record live API responses (needs network access)
npm run build:site        # build the static guideline browser into site/
```

## Implementing a Tool Function

When implementing a stub function:

1. Keep the existing input validation and try-catch structure
2. Add TypeScript types to parameters and return type
3. Use the global `fetch` (Node 18+) for external HTTP calls. Only use openly licensed
   sources: NCBI E-utilities, openFDA, DailyMed, RxNorm. Proprietary monograph providers
   must not be scraped or mirrored.
4. Use `zod` to validate external API response shapes
5. Return a well-typed result object
6. Write tests in `tools.test.ts` that cover valid input, invalid input, and edge cases

Example pattern for an HTTP-based tool:
Keep the network call thin and the parsing pure, so the logic is testable against
`src/__fixtures__/` without network access:

```typescript
import { z } from 'zod';

const EsearchSchema = z.object({
    esearchresult: z.object({ idlist: z.array(z.string()) }),
});

// Pure, and covered by tests that read the fixture.
export function parse_pubmed_search(body: unknown): string[] {
    return EsearchSchema.parse(body).esearchresult.idlist;
}

async function pubmed_search(query: string): Promise<string[]> {
    if (!query) throw new Error('Query is required for PubMed search.');
    try {
        const response = await fetch(`https://eutils.ncbi.nlm.nih.gov/...`);
        if (!response.ok) throw new Error(`PubMed returned HTTP ${response.status}`);
        return parse_pubmed_search(await response.json());
    } catch (error) {
        console.error('PubMed search error:', error);
        throw error;
    }
}
```

## Git Workflow

- Feature branch: `claude/install-typesafe-skill-q70ajh`
- Remote: `daryoushthegreat-wq/Great-AI`
- Commit with descriptive messages describing intent, not just what changed
- Push with: `git push -u origin <branch-name>`

## Known Issues / TODOs

1. **`lab_interpreter` decides severity with a model, including `critical`.** It sends the
   value and reference range to a TypeSafe Score judgment and returns whatever level comes
   back. Two consequences worth weighing: whether a value sits outside its reference range
   is arithmetic that cannot be wrong, but is currently delegated; and `referenceLow` /
   `referenceHigh` are optional, so with neither supplied the model is judging against a
   range it has inferred. There is no deterministic floor and no confidence threshold, so a
   `critical` value scored as `mildly_abnormal` fails silently. Consider computing the
   in/out-of-range flag in code and treating the model's severity as an advisory overlay.
2. **Network-backed tools are unimplemented** — `pubmed_search`, `guideline_search`,
   `guideline_answer_search`, `drug_label_lookup` and `drug_interaction_check` throw
   `NotImplementedError`. They need an environment with outbound access to NCBI, Europe
   PMC, openFDA and RxNorm; run `npm run capture:fixtures` there first, then write the
   parsers against the recorded fixtures.
3. **`clinical_calculator` is implemented** and covered by tests — six formulas, with an
   unrecognised formula rejected rather than approximated.
4. **`lab_interpreter` has no test coverage beyond input validation.** The TypeSafe client
   is constructed by a module-level lazy getter, so there is no seam to stub it. Injecting
   the client would make the mapping logic testable.
