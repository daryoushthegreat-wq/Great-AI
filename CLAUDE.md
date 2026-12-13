# CLAUDE.md — Great-AI Codebase Guide

## Project Overview

Great-AI is a clinical decision support toolkit providing async TypeScript functions for medical research, drug interaction checking, lab result interpretation, and clinical report generation. The codebase is in early development — all tool functions have defined interfaces and input validation but contain stub implementations pending core logic.

## Repository Structure

```
Great-AI/
├── src/
│   ├── tools.ts          # All 8 tool function implementations (primary source)
│   └── tools.test.ts     # Test suite (placeholder — currently misaligned with tools.ts)
├── package.json          # Dependencies only; no scripts configured
└── CLAUDE.md             # This file
```

## Technology Stack

- **Language:** TypeScript (>=4.0.0)
- **Runtime:** Node.js
- **Dependencies:**
  - `zod` (>=3.0.0) — schema validation (intended for input validation)
  - `node-fetch` (>=2.6.0) — HTTP client for external API calls
  - `testing` (^0.4.0) — test framework
  - `typescript` (>=4.0.0) — compiler

**Missing configuration files that need to be created before developing:**
- `tsconfig.json` — TypeScript compiler config
- A test script entry in `package.json`
- `.gitignore`

## Source Code: `src/tools.ts`

The single source file exports 8 named async functions. All follow the same pattern:

```typescript
async function tool_name(param) {
    if (!param) throw new Error('Descriptive validation message');
    try {
        // Implement logic here
    } catch (error) {
        console.error('Tool name error:', error);
        throw error;
    }
}
```

### Tool Functions

| Function | Parameters | Purpose |
|---|---|---|
| `pubmed_search` | `query: string` | Search PubMed medical literature |
| `guideline_search` | `topic: string` | Search clinical practice guidelines |
| `medscape_lookup` | `drug: string` | Look up drug information on Medscape |
| `drug_interaction_check` | `drugs: string[]` (min 2) | Check interactions between drugs |
| `clinical_calculator` | `formula: string, values: any` | Perform clinical formula calculations |
| `lab_interpreter` | `results: any` | Interpret laboratory test results |
| `generate_clinical_report` | `data: any` | Generate structured clinical reports |
| `generate_pptx` | `content: any` | Generate PowerPoint presentations |

All functions are exported as named exports at the bottom of the file.

## Conventions

### Naming
- Functions use `snake_case` (medical/clinical domain convention)
- Error messages are descriptive and include what was missing: `'Query is required for PubMed search.'`

### Error Handling
Every function validates its input first, then wraps logic in try-catch. The catch block logs to `console.error` and re-throws. **Do not swallow errors.**

### Type Annotations
The current code lacks TypeScript type annotations despite using TypeScript. When implementing functions, add proper types — use `zod` for runtime validation of external API responses and complex inputs.

### Exports
All functions are exported as named exports at the end of `tools.ts`. Add new functions to the export block.

## Test File: `src/tools.test.ts`

**The test file is currently a placeholder and does not match the actual implementation.** It imports a non-existent `clinicalTools` default export and tests non-existent `toolA`/`toolB` functions.

When writing real tests:
- Import functions directly: `import { pubmed_search, drug_interaction_check } from './tools';`
- Test input validation errors (pass empty/invalid inputs, expect thrown errors)
- Test successful outputs when logic is implemented
- The test framework supports Jest-style `describe`/`it`/`expect` syntax

## Development Setup

There are no configured npm scripts. To run TypeScript manually:

```bash
npx tsc           # compile
npx ts-node src/tools.ts   # run directly
```

To run tests (once a test script is configured in package.json):
```bash
npm test
```

**Recommended: add these to `package.json`:**
```json
{
  "scripts": {
    "build": "tsc",
    "test": "jest --testPathPattern='src/.*\\.test\\.ts'",
    "dev": "ts-node src/tools.ts"
  }
}
```

## Implementing a Tool Function

Two integration patterns exist. Pick one per tool and keep the existing validation and try-catch structure either way.

- **TypeSafe SDK (judgement over text or data)** — see `lab_interpreter`. Get the client from `getTypeSafeClient()`; never construct `TypeSafeClient` at module load, because that would make every import require `TYPESAFE_API_KEY`. Keep any ordered criteria tuple index-aligned with its label array (see `LAB_SEVERITY_CRITERIA` / `LAB_SEVERITY_LABELS`).
- **External HTTP API** — for literature/guideline lookups (e.g. `pubmed_search`). Use `node-fetch` (see Known Issues: version not yet pinned) and validate the response with `zod`.
- **Local computation** — tools that need no external service (e.g. `clinical_calculator`) should not call either.

When implementing a stub:

1. Keep the existing error message strings verbatim; tests assert on them. Add `zod` parsing of structured inputs after the existing guard, not instead of it.
2. Define exported input and output types first, then annotate the parameters and an explicit return type.
3. Write tests in `tools.test.ts`: the validation failures (each function is async, so use `await expect(fn(...)).rejects.toThrow('<exact message>')`), one success case, and the function's real boundaries (empty string, a `drugs` array with fewer than 2 items, an empty `results` array). Mock `getTypeSafeClient().systemOne` and `fetch`; tests must not need network access or `TYPESAFE_API_KEY`.

Example pattern for an HTTP-based tool (NCBI E-utilities esearch; returns PubMed IDs only):
```typescript
import fetch from 'node-fetch';
import { z } from 'zod';

const EsearchResponseSchema = z.object({
    esearchresult: z.object({ idlist: z.array(z.string()) }),
});

async function pubmed_search(query: string): Promise<string[]> {
    if (!query) throw new Error('Query is required for PubMed search.');
    try {
        const url = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi'
            + `?db=pubmed&retmode=json&term=${encodeURIComponent(query)}`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`PubMed search failed: ${response.status}`);
        return EsearchResponseSchema.parse(await response.json()).esearchresult.idlist;
    } catch (error) {
        console.error('PubMed search error:', error);
        throw error;
    }
}
```

## Git Workflow

- Branches: one `claude/<short-topic>` branch per task (cloud sessions are assigned one); never reuse a branch whose work has merged
- Remote: `origin` → GitHub `daryoushthegreat-wq/Great-AI`
- Write commit messages that state intent, not only the change
- Push with: `git push -u origin <branch-name>`

## Known Issues / TODOs

1. **7 of 8 tool functions are stubs** — every tool except `lab_interpreter` has an `// Implement ... logic` comment inside its `try` block (the wording varies per function)
2. **`tools.test.ts` is misaligned and has no runner** — it imports a non-existent `clinicalTools` and tests `toolA`/`toolB`. Rewriting it is not enough: the only test dependency is `testing@^0.4.0`; the `jest` script suggested above also needs `jest`, `ts-jest` and `@types/jest` installed.
3. **No `tsconfig.json`** — compilation is not configured. Decide the module system first: `node-fetch` is declared as `>=2.6.0`, which installs v3 (ES modules only) and conflicts with a CommonJS build; either pin `node-fetch@^2` (then also add `@types/node-fetch` and set `esModuleInterop`) or drop it for Node 18+'s built-in `fetch`.
4. **Stubs have no type annotations** — parameters and return types of the 7 stubs are implicit `any`; follow `lab_interpreter` (`LabResult[]` → `Promise<LabInterpretation[]>`) as the typed reference
5. **No npm scripts** — `package.json` has no `scripts` field; add `build`, `test`, `dev`
6. **No `.gitignore`** — `node_modules/`, `dist/`, and `.env` files should be excluded (`.env` holds `TYPESAFE_API_KEY`)
7. **Data sources undecided** — `guideline_search` and `drug_interaction_check` have no chosen API; `medscape_lookup` cannot be built as named because Medscape has no public API (pick a licensed or open drug database, or rename the tool). Record the choice here when made.
8. **Undefined inputs/outputs** — the `values` shape and formula list for `clinical_calculator`, the output format of `generate_clinical_report`, and a PPTX library for `generate_pptx` (none is in `package.json`) are not yet chosen.
9. **`TYPESAFE_API_KEY` required at call time** — `lab_interpreter` fails without it; `@typesafe-ai/sdk` is a dependency but is not listed under Technology Stack.
10. **`lab_interpreter` risks** — probabilities are mapped to labels by `Object.values()` order (depends on the SDK's key order); `Promise.all` fails the whole batch if one result fails; `LabResult` fields are not validated at runtime; the returned score indexes `LAB_SEVERITY_LABELS` without a bounds check.
