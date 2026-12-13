# Implementation Readiness Report: `CLAUDE.md`

* **Target:** `CLAUDE.md`, lines 114–159 (`## Implementing a Tool Function` to the end of the file)
* **Stage:** 9, Implementation Readiness Test (preset: Implementation plan only)
* **Reviewers:** `egm-implementation-readiness` (standard: `implementation-readiness-standard`), `egm-codebase-details` (standard: `implementation-readiness-standard`), `egm-style` (persona rubric only). All three completed; none failed.
* **Context given to reviewers:** `src/tools.ts`, `src/tools.test.ts`, `package.json`, `.claude/settings.json`
* **Verdict:** FAIL. All three reviewers independently reached the same main conclusion.

## Root cause

`CLAUDE.md` was written in commit `b6de5e8`. After that, commits `db3851f` and `cf9bff9` implemented `lab_interpreter` with `@typesafe-ai/sdk`, and `CLAUDE.md` was never updated. Most of the Blocker and Major findings come from this. The file still describes a codebase where all 8 tools are untyped stubs and the only integration pattern is `node-fetch` plus `zod`.

The orchestrator checked these facts against the code:

* `src/tools.ts:100` declares `lab_interpreter(results: LabResult[]): Promise<LabInterpretation[]>`, and it is implemented.
* `src/tools.ts:3` imports `TypeSafeClient` and `score` from `@typesafe-ai/sdk`. The comment at `src/tools.ts:5` says the client is created lazily so that importing the module does not need `TYPESAFE_API_KEY`.
* `package.json` lists `@typesafe-ai/sdk ^0.6.0`. Lines 18–31 of `CLAUDE.md`, in the Technology Stack section, do not list it.
* No file in `src/tools.ts` imports `node-fetch` or `zod`.
* The stub comments are not all the same. Examples: `// Implement the search logic here`, `// Implement search logic`, `// Implement lookup logic`.
* The repository root has no `tsconfig.json` and no `.gitignore`.

## Consolidated findings

### 🔴 Blocker

**B1. The known-issues list says every tool is an untyped stub. This is false.**
* Citation: `CLAUDE.md`, section "Known Issues / TODOs", items 1 and 4: "**All tool functions are stubs**" and "**No type annotations** — parameters and return types are implicit `any`".
* `lab_interpreter` is implemented and typed, and only 7 of the 8 tools are stubs. A session that trusts this list may rewrite `lab_interpreter`. The quoted marker `// Implement X logic here` does not match any comment in the code, so searching for it finds nothing.
* Fix: Say that 7 of 8 tools are stubs. Name `lab_interpreter` as implemented and as the typed reference to copy. Describe the stub marker as `// Implement ... logic` inside each `try` block.

**B2. The implementation steps leave out the only integration pattern the code uses.**
* Citation: `CLAUDE.md`, section "Implementing a Tool Function", step 3: "Use `node-fetch` for external HTTP calls (PubMed API, Medscape, etc.)", and the example pattern below it.
* The implemented tool uses the TypeSafe SDK (`getTypeSafeClient().systemOne(...)` with `score(...)`), creates the client lazily, and needs `TYPESAFE_API_KEY`. The section mentions none of this. An implementer can't tell which remaining tools should call an HTTP API, which should use TypeSafe, and which should run locally.
* Fix: Document both patterns. For each remaining stub, state its backend: HTTP API, TypeSafe `systemOne`, or local computation (for example `clinical_calculator`, `generate_pptx`). State the `TYPESAFE_API_KEY` requirement.

### 🟡 Major

**M1. The example code can't compile or run as written.**
* Citation: `CLAUDE.md`, section "Implementing a Tool Function", the code block that starts `import fetch from 'node-fetch';`.
* `PubmedResult` is never defined. `z.object({ ... })` and `` `https://...` `` are placeholders. The code does not check `response.ok`. `PubmedResultSchema.array().parse(data)` assumes the response body is an array, but PubMed E-utilities returns an object (`{ esearchresult: { idlist: [...] } }`), so copying the example would throw at runtime.
* Fix: Add `type PubmedResult = z.infer<typeof PubmedResultSchema>`. Mark the placeholders as placeholders, or give the real endpoint and schema. Show how to unwrap the response and how to handle a non-2xx status, using the existing error-message style.

**M2. The module setup for `node-fetch` is undecided.**
* Citation: `CLAUDE.md`, example import `import fetch from 'node-fetch';` and Known Issues item 3, "**No `tsconfig.json`**".
* `node-fetch >=2.6.0` can install v3, which works only with ES modules. `package.json` has no `"type": "module"`. Version 2 needs `esModuleInterop` and `@types/node-fetch`, and neither is set up. The file doesn't say whether Node 18+ built-in `fetch` is acceptable instead. The tsconfig item names no compiler settings.
* Fix: Pin the `node-fetch` major version, or switch to built-in `fetch`. Give the full `tsconfig.json` contents and list the devDependencies to add.

**M3. There are no endpoints or data sources for the HTTP-backed tools.**
* Citation: `CLAUDE.md`, step 3: "(PubMed API, Medscape, etc.)".
* No base URL, parameters, API key, rate limit or timeout is given for any tool. Medscape has no documented public API. No source is named for `guideline_search` or `drug_interaction_check`.
* Fix: For each HTTP tool, give the endpoint, parameters, auth (with the environment variable name), and timeout and retry policy. If a tool isn't feasible, say so (Medscape is the likely case).

**M4. No result types are defined for the 7 stubs.**
* Citation: `CLAUDE.md`, step 5: "Return a well-typed result object".
* "Well-typed" is a judgement, not an instruction. "Object" also contradicts the example and `lab_interpreter`, which both return arrays. Nothing specifies what `clinical_calculator` takes as `values`, what format `generate_clinical_report` outputs, or which PPTX library `generate_pptx` should use. No PPTX library is in `package.json`.
* Fix: Give each tool its input and output types, or say that defining them is the first task when that tool is implemented.

**M5. There is no test plan, test runner, or mocking approach.**
* Citation: `CLAUDE.md`, step 6: "Write tests in `tools.test.ts` that cover valid input, invalid input, and edge cases", and Known Issues item 2: "rewrite before running tests".
* No test cases are listed. The listed test package is `testing ^0.4.0`. Jest, which `CLAUDE.md` recommends elsewhere, is not installed, and neither are `ts-jest` or `@types/jest`. Rewriting the test file doesn't make tests runnable. Nothing explains how to mock `fetch` or the TypeSafe client, so tests would make live network calls or fail without `TYPESAFE_API_KEY`. The tools are async, so validation errors arrive as rejected promises. Tests need `await expect(fn(...)).rejects.toThrow('<exact message>')`.
* Fix: Name the test runner and its config. List test cases for each tool with the exact error strings, for example `'At least two drugs are required for interaction check.'`. Describe how to mock `fetch` and `getTypeSafeClient().systemOne`.

**M6. The Git Workflow section hard-codes a branch from one past session.**
* Citation: `CLAUDE.md`, section "Git Workflow": "Feature branch: `claude/add-claude-documentation-aowWK`".
* This is the branch a single past session used, written as if it were a project rule. It conflicts with the generic `<branch-name>` in the push command. Future sessions may push to a stale branch.
* Fix: Remove it, or replace it with a naming rule (for example `claude/<short-description>`).

**M7. The known-issues list leaves out setup requirements and risks that are in the code.**
* Citation: `CLAUDE.md`, section "Known Issues / TODOs".
* It doesn't list the `@typesafe-ai/sdk` dependency or the `TYPESAFE_API_KEY` variable. Item 6 mentions `.env` but never names the variable it would hold. It doesn't list these risks in `lab_interpreter`:
  * Probabilities are mapped to labels by the order of `Object.values()` (`src/tools.ts:123-126`), which depends on the order the SDK returns keys in.
  * `Promise.all` rejects the whole batch when one result fails.
  * Individual `LabResult` fields are never checked at runtime.
  * The returned score is used as an index into `LAB_SEVERITY_LABELS` without a bounds check.
* Fix: Add the SDK and environment variable to setup, and add these risks as TODOs.

### 🟢 Nit

* **N1.** Step 1, "Keep the existing input validation", doesn't say whether to keep the existing error strings word for word (tests depend on them) or whether `zod` input parsing replaces or follows the current checks.
* **N2.** Step 6, "edge cases", is undefined. Name the real boundaries instead: an empty string, a `drugs` array with fewer than 2 items, an empty `results` array.
* **N3.** Git Workflow, "Remote: `daryoushthegreat-wq/Great-AI`", doesn't say whether this is the GitHub repository or the git remote name. The push command uses `origin`.
* **N4.** Git Workflow, "Commit with descriptive messages describing intent", repeats itself. Suggested: "Write commit messages that state intent, not only the change."
* **N5.** Known Issues item 6 (`.gitignore`) doesn't give the exact file contents, and the build folder (`dist/`) depends on the tsconfig, which is not yet specified.
* **N6.** The section doesn't mention the SessionStart hook in `.claude/settings.json`, which runs `.claude/hooks/session-start.sh` at the start of every session.
* **N7.** This is outside the reviewed lines but was found during the review. Line 81 calls `clinicalTools` a "default export", but `src/tools.test.ts` imports it by name (`import { clinicalTools }`).

## Claims checked and kept

* "No `tsconfig.json`", "No `.gitignore`": confirmed. Neither file exists.
* "No npm scripts": confirmed. `package.json` has no `scripts` field.
* "`tools.test.ts` is misaligned": confirmed. It imports a non-existent `clinicalTools` and tests `toolA` and `toolB`.

## Traceability matrix

| Consolidated | implementation-readiness | codebase-details | style |
| :--- | :--- | :--- | :--- |
| B1 | #2 | #1, #2 | #1, #2 |
| B2 | #1 | #3 | #3 |
| M1 | #4 | #4 | #5 |
| M2 | #5 | #4 | #5 |
| M3 | #3 | #5 | #3 |
| M4 | #4 | #5 | #6 |
| M5 | #6 | #6 | #7, #8 |
| M6 | #7 | #9 | #4 |
| M7 | #8 | #7 | — |
| N1 | #9 | #5 | — |
| N2 | — | — | #7 |
| N3 | — | — | #10 |
| N4 | — | — | #9 |
| N5 | #10 | — | — |
| N6 | — | #9 | — |
| N7 | — | #8 | — |

Severity differences between reviewers: codebase-details rated the type-annotation claim (B1) a Blocker, and implementation-readiness rated it Major. Implementation-readiness rated the missing SDK pattern (B2) a Blocker, and the other two rated it Major. Both items are consolidated as Blockers because each contradicts the code. Codebase-details rated the stale branch (M6) a Nit, and the other two rated it Major. It is consolidated as Major because a session may push to that branch.

## Failed reviewers

None.
