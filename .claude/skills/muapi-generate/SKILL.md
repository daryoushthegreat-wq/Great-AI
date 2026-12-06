---
name: muapi-generate
description: Generate or edit images and videos with 200+ hosted AI models (Flux, Nano Banana, Seedream, GPT-4o image, Midjourney, Kling, Veo, Sora, Wan, Seedance…) through the Muapi.ai API. Use when the user asks to create, edit, upscale or animate an image, make a video from text or from an image, or produce visuals (illustrations, slide images, figures, mockups). Requires a Muapi.ai API key; generations are billed to that account.
---

# Muapi image & video generation

One CLI, `scripts/muapi.mjs` (Node 18+, no dependencies), wraps the Muapi.ai flow:
upload local files → POST `/api/v1/<endpoint>` → poll `/api/v1/predictions/<id>/result` → download outputs.
Model catalogue: `models.json` (208 models: 51 t2i, 57 i2i, 40 t2v, 60 i2v), extracted from
Open-Higgsfield-AI (MIT). Paths below are relative to this skill's directory.

## Auth

- `MUAPI_API_KEY` env var, sent as the `x-api-key` header.
- In a Claude cloud session, prefer saving the key as a network secret for host `api.muapi.ai`
  (header `x-api-key`, no prefix) via the credential form; the proxy injects it and the script's
  placeholder value is replaced. Never ask the user to paste the key into chat.
- Behind an HTTPS proxy (Claude cloud sessions), run every command with `NODE_USE_ENV_PROXY=1 node --no-warnings scripts/muapi.mjs ...`; otherwise `fetch failed`.
- Output files are served from a CloudFront host (e.g. `d3adwkbyhxyrtq.cloudfront.net`); it must be allowed by the network for `--out` downloads to work.
- An output under `/webassets/` with `cost.amount_usd` 0 is a Muapi sample image, not a generation: the account likely has no credits.
- 401/403 → key missing or wrong. 402 / "insufficient" → account out of credits. Tell the user; don't retry in a loop.

## Workflow

1. **Pick a model.** `node scripts/muapi.mjs models --kind t2i` (or `i2i`, `t2v`, `i2v`), or `--search flux`.
   Kinds: t2i text→image, i2i image→image/edit, t2v text→video, i2v image→video.
2. **Check its inputs.** `node scripts/muapi.mjs info <id>` shows allowed enums (aspect ratios, resolutions, durations), defaults and the image field.
3. **Dry run** to see the exact request without spending credits: add `--dry-run`.
4. **Run** with `--out <dir>` so outputs are downloaded:
   ```bash
   node scripts/muapi.mjs run nano-banana-2 --prompt "..." --aspect 16:9 --resolution 2k --out ./out
   node scripts/muapi.mjs run nano-banana-2-edit --image ref1.png --image ref2.png --prompt "..." --out ./out
   node scripts/muapi.mjs run kling-v2.6-pro-t2v --prompt "..." --duration 5 --aspect 16:9 --out ./out
   ```
   Output: JSON on stdout with `request_id`, `outputs` (hosted URLs) and `files` (absolute local paths). Progress goes to stderr.
5. **Show the user the file** (send/attach it); don't just paste URLs.

## Flags

| Flag | Maps to |
|---|---|
| `--prompt` | `prompt` |
| `--image <path\|url>` (repeatable) | the model's image field (`image_url`, `images_list`, …). Local files are uploaded first. |
| `--aspect`, `--resolution`, `--quality`, `--duration`, `--seed` | same-named inputs; validated against the model's enum |
| `--set key=value` (repeatable) | any other input (`negative_prompt`, `num_images`, effect `name`…). JSON values allowed. |
| `--timeout <s>` | polling limit (default 240 s images, 900 s video) |

If polling times out, the job keeps running server-side: `node scripts/muapi.mjs status <request_id> --out ./out`.

## Defaults when the user doesn't specify

- Image: `nano-banana-2` (t2i) or `nano-banana-2-edit` (i2i, up to 14 reference images). Confirm the id with `models --search` because the catalogue is a snapshot.
- Video: ask about length and budget before running. Video models cost far more than images.
- Run one generation, show it, then iterate. Don't batch-spend credits speculatively.

## Prompt craft (cinematic shots)

Add camera language to the prompt rather than relying on model knobs: camera body ("full-frame digital cinema camera", "classic 16mm film camera"), lens ("classic anamorphic lens", "vintage prime lens"), focal perspective (14mm "wide-angle perspective", 50mm "standard portrait perspective", 85mm "classic portrait perspective") and aperture (f/1.4 "shallow depth of field, creamy bokeh"; f/11 "deep focus clarity, sharp foreground to background").

## Limits and cautions

- `models.json` is a snapshot. Muapi may add, rename or retire endpoints. An unknown-endpoint 404 means you should check muapi.ai's docs, and `--set` can supply inputs the snapshot lacks.
- Uploaded files and prompts go to Muapi's servers. Don't upload patient data, PHI or other confidential images.
- Respect model and content policies. Don't generate likenesses of real people without consent, and don't make deceptive media.
