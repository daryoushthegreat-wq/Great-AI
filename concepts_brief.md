# Concepts Brief: Real PubMed search for pubmed_search

Author: Claude. Date: 2026-12-13. Mode: BRAINSTORM.

## Reviewer Status

No reviewer ran. The synthesizer had no subagent-spawning tool (only Read, Grep, Glob, Write), so none of the seven lenses was launched or retried. Each is `not run`. This brief is the synthesizer's own reading of `CLAUDE.md`, `src/tools.ts` and `package.json`. It is not a multi-lens result, and no lens should be counted as having found nothing.

| Reviewer | Status |
| --- | --- |
| egm-design | not run |
| egm-codebase-details | not run |
| egm-zoom-out | not run |
| egm-comprehension | not run |
| egm-implementation-readiness | not run |
| egm-structural | not run |
| egm-inventive-catalyst | not run |

## Overview

`pubmed_search(query)` at `src/tools.ts:14` is a stub. The proposal is to call NCBI E-utilities (esearch, then efetch), return up to 10 records with full abstract, PMID, year and study type, ordered newest first, and make no-results, connection-failure and rate-limit states explicit to the model.

## Analysis (critique first)

1. **Newest-first is the wrong default for clinical answers.** It puts preliminary or small studies ahead of systematic reviews, meta-analyses and RCTs. The model reads only 10 abstracts and will weigh them roughly equally. Recommended: fetch a larger candidate set, then rank by evidence tier (systematic review/meta-analysis, RCT, other trial, cohort/case-control, case report, other), with year descending inside each tier. Return `study_type` and `year` so the ordering is visible. If the requester insists on newest-first, offer it as an option (`sort: 'recency' | 'evidence'`), and label the ordering in the result.
2. **Throw versus typed status is a false choice.** CLAUDE.md forbids swallowing errors, and the model must see the state. These can both hold if the function layers. Layer 1 (`fetch_pubmed`) throws typed errors (`PubmedRateLimitError`, `PubmedNetworkError`, `PubmedParseError`) after logging. Layer 2, the tool entry point `pubmed_search`, catches only those typed errors, logs, and returns a discriminated union `{status: 'ok' | 'no_results' | 'rate_limited' | 'error', ...}`. Catching and converting is not swallowing if it logs and surfaces the state. Unexpected errors (bugs) still rethrow. This is a deliberate deviation from the stub's catch-and-rethrow pattern and needs a one-line note added to CLAUDE.md. Also, `ok` results should carry an instruction field to the model (for example "Do not present claims as evidence-backed if status is not ok"), because a status code alone does not prevent an answer from memory.
3. **A fixed 10 results hides truncation.** Return `total_found` and `returned` so the model knows when the evidence is a sample.
4. **Abstract-less records.** Many PubMed records have no abstract (letters, editorials, older papers). The requirement says each result has a full abstract. Decide: exclude them (and report the count excluded) or include with `abstract: null`. Recommended: filter with `hasabstract[text]` in the query and report the count, so the 10 slots are not wasted.
5. **Retractions.** Retracted papers must not reach the model as evidence. Efetch publication types include "Retracted Publication" and retraction notices carry "Retraction of Publication". Exclude the first from results (`NOT retracted publication[pt]`) or flag it. Flagging is safer than silent exclusion.
6. **Study type is derived, not given.** PubMed has multiple, overlapping `PublicationType` values (for example "Journal Article" plus "Randomized Controlled Trial"). The mapping needs an explicit precedence table, and an `other`/`unknown` value. "Journal Article" alone must not be reported as a study type. Name the table in code and test it.
7. **Query construction.** Raw model-written text goes into the `term` parameter. Decide whether to pass it verbatim (the model can use field tags and MeSH) or to wrap it. Always URL-encode, cap length, and reject queries that are only whitespace (the current `!query` check passes `"   "`).
8. **Rate limits and keys.** E-utilities allow 3 requests/second without an API key and 10/second with one. The esearch + efetch flow uses two requests per call, and parallel model calls can exceed the limit. Read `NCBI_API_KEY` from the environment (optional), send `tool` and `email` parameters, handle HTTP 429, and consider a small in-process throttle. Do not log the key.
9. **Two requests, one failure mode each.** esearch can succeed and efetch fail. Treat this as `error`, not a partial `ok`.
10. **XML parsing.** Efetch's useful output is XML, and the stack has no XML parser. Options: add a parser dependency (for example `fast-xml-parser`), or use esummary (JSON, but no abstracts), which is insufficient. A new dependency is a cost to accept explicitly. Zod then validates the parsed shape. Abstracts can be structured (`BACKGROUND`, `METHODS`, ...) and contain inline markup, so "full abstract" must be defined as joined labelled sections.
11. **CLAUDE.md is stale relative to the code.** `tools.ts` already imports `@typesafe-ai/sdk` (present in `package.json`) and `lab_interpreter` is implemented. CLAUDE.md says all tools are stubs and lists no such dependency. Update it when this lands.
12. **Testability.** Network is hard to test. Inject a `fetch` implementation as an optional parameter or a module-level setter, and keep fixtures of real efetch XML (normal, structured abstract, no abstract, retracted, empty result, 429). `tools.test.ts` is a placeholder and `package.json` has no scripts, tsconfig or jest. Tests need a runner first. `testing@^0.4.0` is declared but the guide says Jest style, so the runner choice is unresolved.
13. **Medical-safety framing.** A result with `status: 'ok'` still does not mean the evidence answers the question. The tool should not claim relevance, only retrieval.

## Goals vs. Non-Goals

Goals
- Real esearch/efetch retrieval, up to 10 records, with abstract, PMID, year, study type.
- Explicit `ok`, `no_results`, `rate_limited`, `error` states the model cannot mistake for evidence.
- Zod-validated parsing, typed return, logged errors, named export.
- Tests runnable offline.

Non-Goals
- Full-text retrieval, citation graphs, or relevance judgement.
- Cross-tool caching or a shared HTTP client for the other seven tools.
- Fixing the other stubs, `tsconfig`, or `.gitignore`, other than what the tests need.
- Ranking beyond the evidence-tier and year rule.

## Alternatives Weighed

| Option | For | Against |
| --- | --- | --- |
| A. Throw on every failure | Matches CLAUDE.md literally | Model gets an exception string or nothing; `no_results` is not an error; the caller must translate |
| B. Return typed status for everything | Model sees every state | Hides bugs unless unexpected errors still rethrow |
| C. Layered (recommended) | Typed errors thrown inside, status returned at the boundary, bugs rethrow | Needs a documented deviation |
| Newest-first only | Matches request | Evidence-weak ordering |
| Evidence-tier then year (recommended default) | Better for clinical use | Differs from the requested ordering; needs approval |
| esummary only | JSON, no XML parser | No abstracts, fails the requirement |
| Third-party PubMed client | Less code | New dependency, less control over the status mapping |

## Key Decisions & Staging for Next Steps

Decisions needed from the requester
1. Ordering: keep newest-first or move to evidence-tier then year. Recommended: tier, with `sort` option.
2. Failure surface: approve layered design (throw internally, typed status at the tool boundary) and the CLAUDE.md note.
3. Abstract-less and retracted records: exclude and count (recommended) or include and flag.
4. Accept an XML parser dependency.
5. Test runner (Jest with ts-jest, or the declared `testing` package).

Staging
1. Add `tsconfig.json`, a `test` script and a runner, and rewrite `tools.test.ts` for the current exports.
2. Define types and zod schemas, the publication-type precedence table, and the typed errors.
3. Implement esearch, efetch, XML parse, throttle, and key handling, with injectable fetch.
4. Implement the boundary layer and status mapping.
5. Fixture tests for all states, then one manual live check with and without an API key.
6. Update CLAUDE.md (stale stub claim, the status-return convention).
