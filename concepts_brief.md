# Real PubMed search for `pubmed_search`

* **Author:** Claude
* **Date:** 2026-12-13

**Review status:** All seven Goldfish reviewers completed (design, codebase details, zoom-out, comprehension, implementation readiness, structural, inventive catalyst). The earlier single-context draft of this file was replaced by this version.

## Overview

`pubmed_search(query)` in `src/tools.ts` (line 14) is a stub. It checks that `query` is not empty, then runs an empty `try` block that logs and rethrows. It returns `undefined`.

The goal is a real PubMed search. A large language model will read the results to answer clinical questions. The requested behavior:

* Return up to 10 results.
* Each result has the full abstract, the PMID, the publication year and the study type.
* Order the results newest first.
* When there are no results, the connection fails, or a rate limit is hit, the model is told that explicitly. Otherwise it might answer from memory and present the answer as evidence-backed.

The last point is the safety requirement. Everything else in this brief serves it or constrains it.

## Analysis

### 1. The error contract is undecided, and it must be settled first (all seven reviewers)

`CLAUDE.md` says "do not swallow errors" and shows a function that returns a bare `PubmedResult[]`. The feature needs the model to learn about three conditions: no results, connection failure and rate limit. A bare array cannot express them. An empty array looks the same whether no evidence exists, the network failed, or the request was throttled. A thrown error depends on a caller that is not in this repo to turn it into text the model sees. If that caller does not, the model sees a stack trace or nothing, and may answer from memory. The stub today returns `undefined`, which is the worst case.

The reviewers converged on one design:

* Return a single result type with a `status` field: `ok`, `no_results`, `rate_limited`, `unavailable`, and possibly `invalid_response`. Each non-`ok` status carries a short message for the model, for example "No evidence was retrieved. Do not present an answer as evidence-backed."
* Expected operational states are returned as data. They are also logged with `console.error`, so nothing is silent.
* Genuine faults still throw after logging: an empty or non-string query, and a response whose shape does not match the schema.
* `CLAUDE.md` needs a wording change. "Do not swallow errors" should mean "do not hide failures from the model or the operator". A logged, typed return that reaches the model is not hiding anything.

Two reviewers argued the alternative (typed thrown errors converted by a caller adapter) is workable, but nothing in this repo shows that adapter. One decision is needed, and the design should not build both.

Second-order effects:

* The other six stub tools will copy whatever shape is chosen here. A shared envelope (for example `ToolResult<T>`) in its own types module is cheaper than six different ones.
* `generate_clinical_report` should receive the structured result, not prose, so a "search failed" state cannot be dropped silently in a report.
* A model can still ignore the instruction text. The message reduces the risk. It does not remove it.

### 2. "Newest first" can put weak evidence ahead of strong evidence (six reviewers)

If the 10 results are chosen by date, they are the 10 newest matches, not the 10 best. For a clinical question these may be letters, case reports, small preliminary studies or records not yet fully indexed, while landmark trials and systematic reviews fall outside the top 10. The model tends to treat whatever is first in the list as the most important.

The reviewers proposed variations on one idea: separate selection from display.

* Retrieve a larger candidate pool by relevance (30 to 50 PMIDs), choose 10 using a documented rule, then sort those 10 newest first. The requested display order is kept.
* Or retrieve the 10 best matches by relevance and sort them by date in our own code, which is simpler and needs no larger pool.
* Whatever is chosen, the result must say how the 10 were selected and how they are ordered, and every record must show its study type and year.
* If you want strict newest-first selection, the tool description must tell the model that order is by date and not quality.

This departs from the requested wording, so it needs your decision.

### 3. The NCBI API does not return all four fields in one call (codebase, readiness, design, structural)

* `esearch` returns PMIDs only. Abstracts come from `efetch`, which returns XML. `esummary` returns JSON but has no abstract. So each search costs two HTTP calls and needs an XML parser. The repo has none (the reviewers suggested `fast-xml-parser`). If `efetch` fails after `esearch` succeeds, the rule should be all-or-nothing with status `unavailable`, not a half-built result.
* Publication type is a list, and "Journal Article" appears on almost every record. Many new records have no specific type.
* The year can come from `PubDate`, `ArticleDate` or a `MedlineDate` string such as "2019 Jan-Feb". Some records have none.
* Abstracts can be missing, structured into labeled sections, or contain inline markup.
* NCBI sometimes returns HTTP 200 with an error inside the body. A lenient parser would turn that into an empty list, which looks like "no results". Treat `no_results` as true only when the reported count is 0 and there is no error field.

### 4. Study type must be passed through, not inferred (five reviewers)

Do not infer study type from the abstract text or with the TypeSafe classifier already used by `lab_interpreter`. That adds cost, latency and nondeterminism to a function whose purpose is trustworthy evidence. Pass through PubMed's `PublicationType` list verbatim. If a derived label is wanted, use a documented precedence table (for example Meta-Analysis, then Systematic Review, then Randomized Controlled Trial, and so on). Return `unspecified` when nothing specific matches, and never guess. The label is NLM metadata, not a quality grade, and can lag for new records.

### 5. Records the tool must handle explicitly (readiness, design, inventive catalyst, comprehension)

* **No abstract:** return `abstract: null` with an availability flag and keep the record. Do not return an empty string, which the model could read as "no findings".
* **Structured abstracts:** keep the section labels (BACKGROUND, METHODS and so on).
* **Retracted papers:** surface `Retracted Publication` as a visible flag, or exclude those records. Pick one.
* **Missing year:** return `null` and sort those last.
* **Totals:** return the total number of matches and the number returned, so the model knows a list of 10 is a slice. Return the query PubMed actually ran (`querytranslation`), because PubMed may rewrite it.
* **Untrusted text:** abstract text is third-party content. The result should say it is source material, not instructions.

### 6. Operations: rate limits, timeouts, configuration, logging (readiness, design, codebase, structural)

* NCBI allows about 3 requests per second without an API key and about 10 with one. These figures are from the reviewers' recollection of NCBI policy and should be checked against NCBI's current documentation before the limits are coded. At two calls per search, parallel tool calls can reach the limit quickly.
* `node-fetch` v2 has no default timeout, so a hung connection would hang the tool. Every call needs a timeout.
* Retries should be bounded, with backoff that honors `Retry-After`. After the retries are used up, return `rate_limited` with a retry hint.
* An optional `NCBI_API_KEY` (plus the `tool` and `email` parameters NCBI asks for) should be read lazily, like the TypeSafe client at `tools.ts` lines 5 to 11. The key must never appear in logs or error messages, because it sits in the URL.
* Do not log raw queries. Clinical queries can contain patient details. Log status, step, latency, HTTP code, retry count and result counts.
* Token cost: 10 full abstracts are roughly 3,000 to 7,000 tokens per call (reviewers' estimates). The requirement says full abstracts, so no silent truncation. If a size cap is added, it must be a named constant and any cut must be flagged.

### 7. The repo cannot build or test this feature yet (codebase, readiness, structural, comprehension)

* No `tsconfig.json`, no npm scripts, no `.gitignore`, no XML parser. `jest` is recommended by `CLAUDE.md` but is not in `package.json`.
* `src/tools.test.ts` imports an export that does not exist and cannot pass.
* `node-fetch` is imported nowhere yet. The range `>=2.6.0` allows v3, which is ESM-only, and there is no `tsconfig.json` to say which module system applies. Node's built-in `fetch` would avoid this, but `CLAUDE.md` prescribes `node-fetch`.
* `tools.ts` imports `@typesafe-ai/sdk`, which `CLAUDE.md` does not list. Any test that imports `./tools` loads that package too. Check it installs.
* `CLAUDE.md` is stale: it says every tool is a stub, but `lab_interpreter` is implemented and typed.
* Tests must use mocked fetch and saved XML fixtures, not live NCBI.

### 8. Structure (structural, zero-based scope reviewers)

A real client needs search, fetch, XML parsing, schemas, study-type mapping, retry logic and the result type, probably 250 lines or more. The structural reviewer recommended keeping `pubmed_search` exported from `tools.ts` as a thin wrapper and putting the implementation in `src/pubmed/` (`client.ts`, `parse.ts`, `schemas.ts`, `types.ts`). The Contrarian reviewer's smallest version is about 60 to 80 lines in `tools.ts`: two calls, a parser, a zod-validated parse, and the status-tagged return, with no cache, limiter, retry layer or sort options. These two views conflict, and the right size depends on how many of the operational items in section 6 are in scope for the first version.

### Ideal Final Result

`pubmed_search(query)` returns one self-describing, typed result. It holds the status, the query that was run, the total found, and up to 10 records. Each record has its PMID, year, publication types and full abstract, with missing abstracts, retractions and truncation flagged. A failure cannot look like an empty or successful result, and a caller needs no knowledge of NCBI internals. Operational failures are both logged and returned. Only caller bugs throw.

## Goals vs. Non-Goals

* **In-Scope Goals:**
  * A real search using NCBI E-utilities (`esearch`, then `efetch`).
  * Up to 10 results, each with PMID, year, publication types and the full abstract, with newest-first display.
  * A typed result that makes no-results, failure and rate-limit states unmistakable to the model, with a message for each.
  * Explicit handling of missing abstracts, missing years, retracted records and total match counts.
  * Input validation (trimmed, non-empty string, maximum length) and a request timeout.
  * Tests with mocked fetch and saved XML fixtures.
* **Out-of-Scope Non-Goals (proposed, pending your confirmation):**
  * Query rewriting, MeSH expansion or filters. The model writes PubMed syntax in `query`.
  * Inferring study type from abstract text.
  * Configurable sort modes.
  * Relevance re-ranking beyond the single selection rule chosen in decision 2 below.
  * Any change to the other seven tools, other than adopting the shared result envelope if you choose one.

## Alternatives Weighed

* **Throw typed errors and let a caller adapter format them for the model.** Not recommended here. Nothing in this repo shows such an adapter, so the model-facing behavior would be undefined. Raised by several reviewers as a possible alternative, not rejected by the author.
* **Return a bare `PubmedResult[]` (the `CLAUDE.md` example).** Rejected on technical grounds. It cannot tell "no evidence exists" from "the search failed".
* **Select the 10 results by publication date.** Not recommended by six reviewers. It selects recency, not evidence strength. Kept as an option only if you require it and accept the tool description caveat.
* **Infer study type with the TypeSafe classifier or from abstract text.** Rejected on technical grounds. It adds an LLM call per article, cost and nondeterminism, and a wrong label would be read as authoritative.
* **Use `esummary` instead of `efetch`.** Rejected on technical grounds. It has no abstract.
* **Use the Consensus or Firecrawl research tools.** Rejected on technical grounds. They are tools of the agent environment, not something this TypeScript module can call.
* **Cache results by PMID or query.** Deferred. The reviewers disagree: the design and inventive reviewers suggest a short TTL cache, the Contrarian reviewer says not to build one. It adds shared state and staleness risk (retractions) to a stateless tool.
* **Client-side rate limiter or queue.** Deferred. One reviewer wants a module-level limiter, another wants none beyond returning `rate_limited` on HTTP 429. It depends on how much concurrent use you expect.

## Key Decisions & Staging for Next Steps

**Decisions needed from you before `egm-draft`:**

1. **Failure reporting.** Return a status-tagged result for expected states and throw only for caller bugs (recommended by all seven reviewers), or throw typed errors?
2. **Selection and ordering.** Choose the 10 by relevance and display them newest first (recommended), or choose strictly by date?
3. **Size of the first version.** Minimal in `tools.ts` (about 60 to 80 lines, no limiter or cache), or a `src/pubmed/` module with limiter, retry and tests?
4. **Retracted records.** Flag them or exclude them?
5. **Whether to amend `CLAUDE.md`** to reconcile "do not swallow errors" with the status result, and to correct the stale dependency and stub statements.

**Prerequisites that block implementation, regardless of the decisions above:**

* Add `tsconfig.json`, npm scripts, a test runner and `.gitignore`. Resolve the `jest` versus `testing` mismatch.
* Pin `node-fetch` or use the built-in `fetch`, and settle the module format.
* Add an XML parser dependency.
* Confirm `@typesafe-ai/sdk` installs.
* Replace the placeholder `tools.test.ts`.

**Handoff to `egm-draft`:** decisions 1 to 5 become the first section of the design document. The reviewer findings above feed its requirements, alternatives and test plan.
