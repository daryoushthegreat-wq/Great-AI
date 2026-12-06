#!/usr/bin/env node
// Muapi.ai CLI: generate images/videos via 200+ hosted models.
// Request/poll/upload protocol adapted from Open-Higgsfield-AI (MIT), src/lib/muapi.js.
//
// Usage:
//   muapi.mjs models [--kind t2i|i2i|t2v|i2v] [--search text]
//   muapi.mjs info <model-id>
//   muapi.mjs run <model-id> [--prompt "..."] [--image path|url]... [--aspect 16:9]
//             [--resolution 1080p] [--quality high] [--duration 5] [--seed 42]
//             [--set key=value]... [--out dir] [--timeout seconds] [--dry-run]
//   muapi.mjs upload <file>
//   muapi.mjs status <request-id> [--out dir]
//
// Auth: MUAPI_API_KEY env var. In a Claude cloud session the egress proxy may inject
// the x-api-key header for api.muapi.ai, in which case any placeholder value works.
// Behind an HTTPS proxy, run with NODE_USE_ENV_PROXY=1 (Node >= 22.21): built-in fetch ignores HTTPS_PROXY otherwise.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const BASE = process.env.MUAPI_BASE_URL || 'https://api.muapi.ai';
const KEY = process.env.MUAPI_API_KEY || 'proxy-injected';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const MODELS = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'models.json'), 'utf8'));

function die(msg) { console.error(`error: ${msg}`); process.exit(1); }

function parseArgs(argv) {
  const pos = [], opt = { image: [], set: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { pos.push(a); continue; }
    const k = a.slice(2);
    if (k === 'dry-run') { opt.dryRun = true; continue; }
    const v = argv[++i];
    if (v === undefined) die(`--${k} needs a value`);
    if (k === 'image' || k === 'set') opt[k].push(v); else opt[k] = v;
  }
  return { pos, opt };
}

function findModel(id) {
  const m = MODELS.find(x => x.id === id);
  if (!m) die(`unknown model "${id}". Try: muapi.mjs models --search ${id}`);
  return m;
}

async function api(method, url, body, headers = {}) {
  const res = await fetch(url, { method, headers: { 'x-api-key': KEY, ...headers }, body });
  const text = await res.text();
  if (!res.ok) {
    const err = new Error(`${method} ${url} -> ${res.status} ${res.statusText}: ${text.slice(0, 500)}`);
    err.status = res.status;
    throw err;
  }
  try { return JSON.parse(text); } catch { return text; }
}

async function upload(file) {
  if (!fs.existsSync(file)) die(`file not found: ${file}`);
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), path.basename(file));
  const data = await api('POST', `${BASE}/api/v1/upload_file`, form);
  const url = data.url || data.file_url || data.data?.url;
  if (!url) throw new Error(`upload returned no URL: ${JSON.stringify(data)}`);
  return url;
}

const isUrl = s => /^https?:\/\//i.test(s);

function coerce(spec, v) {
  if (spec && (spec.type === 'int' || spec.type === 'float' || spec.type === 'number')) {
    const n = Number(v); if (!Number.isNaN(n)) return n;
  }
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^[\[{]/.test(v)) { try { return JSON.parse(v); } catch {} }
  return v;
}

async function buildPayload(model, opt) {
  const p = {};
  const put = (k, v) => {
    if (v === undefined) return;
    const spec = model.inputs[k];
    const val = coerce(spec, String(v));
    if (spec?.enum && !spec.enum.map(String).includes(String(val)))
      die(`${k}=${val} not allowed for ${model.id}. Allowed: ${spec.enum.join(', ')}`);
    if (!spec) console.error(`warning: "${k}" is not a documented input of ${model.id}; sending anyway`);
    p[k] = val;
  };
  put('prompt', opt.prompt);
  put('aspect_ratio', opt.aspect);
  put('resolution', opt.resolution);
  put('quality', opt.quality);
  put('duration', opt.duration);
  if (opt.seed !== undefined) put('seed', opt.seed);
  for (const kv of opt.set) {
    const i = kv.indexOf('=');
    if (i < 1) die(`--set expects key=value, got "${kv}"`);
    put(kv.slice(0, i), kv.slice(i + 1));
  }
  if (opt.image.length) {
    if (model.kind === 't2i' || model.kind === 't2v')
      console.error(`warning: ${model.id} is ${model.kind}; images are usually ignored. Use an i2i/i2v model.`);
    const urls = [];
    for (const img of opt.image) {
      if (isUrl(img)) urls.push(img);
      else if (opt.dryRun) urls.push(`<upload:${img}>`);
      else { const u = await upload(img); console.error(`uploaded ${img} -> ${u}`); urls.push(u); }
    }
    if (model.maxImages && urls.length > model.maxImages) die(`${model.id} accepts at most ${model.maxImages} images`);
    const field = model.imageField || 'image_url';
    if (field === 'images_list') p.images_list = urls;
    else { p[field] = urls[0]; if (urls.length > 1) console.error(`warning: ${model.id} takes one image; extra images ignored`); }
  } else if ((model.kind === 'i2i' || model.kind === 'i2v') && model.inputs[model.imageField || 'image_url'] !== undefined) {
    console.error(`warning: ${model.id} expects an input image (--image)`);
  }
  return p;
}

async function poll(id, timeoutSec) {
  const deadline = Date.now() + timeoutSec * 1000;
  let last = '';
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 3000));
    let data;
    try { data = await api('GET', `${BASE}/api/v1/predictions/${id}/result`); }
    catch (e) { if (!e.status || e.status >= 500) { console.error(`poll retry: ${e.message}`); continue; } throw e; }
    const s = String(data.status || '').toLowerCase();
    if (s !== last) { console.error(`status: ${s || '(none)'}`); last = s; }
    if (['completed', 'succeeded', 'success'].includes(s)) return data;
    if (['failed', 'error'].includes(s)) throw new Error(`generation failed: ${data.error || JSON.stringify(data).slice(0, 500)}`);
  }
  throw new Error(`timed out after ${timeoutSec}s; resume with: muapi.mjs status ${id}`);
}

function outputsOf(r) {
  const o = r.outputs || r.output || r.url || r.data?.outputs;
  const list = Array.isArray(o) ? o : [o];
  return list.map(x => (typeof x === 'string' ? x : x?.url)).filter(Boolean);
}

async function download(urls, dir, stem) {
  fs.mkdirSync(dir, { recursive: true });
  const saved = [];
  for (const [i, u] of urls.entries()) {
    const res = await fetch(u);
    if (!res.ok) { console.error(`download failed (${res.status}): ${u}`); continue; }
    const ext = path.extname(new URL(u).pathname) || (res.headers.get('content-type')?.includes('video') ? '.mp4' : '.png');
    const f = path.join(dir, `${stem}${urls.length > 1 ? `-${i + 1}` : ''}${ext}`);
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
    saved.push(path.resolve(f));
  }
  return saved;
}

async function finish(result, opt, stem) {
  const urls = outputsOf(result);
  if (urls.some(u => u.includes('/webassets/')) && !(result.cost?.amount_usd > 0))
    console.error('warning: output is a Muapi stock/sample asset at $0 cost, not a real generation. Check the account has credits.');
  const files = opt.out ? await download(urls, opt.out, stem) : [];
  console.log(JSON.stringify({ request_id: result.id || result.request_id, status: result.status, outputs: urls, files }, null, 2));
}

const { pos, opt } = parseArgs(process.argv.slice(2));
const cmd = pos[0];
try {
  if (cmd === 'models') {
    const q = (opt.search || '').toLowerCase();
    for (const m of MODELS) {
      if (opt.kind && m.kind !== opt.kind) continue;
      if (q && !`${m.id} ${m.name}`.toLowerCase().includes(q)) continue;
      console.log(`${m.kind}\t${m.id}\t${m.name}`);
    }
  } else if (cmd === 'info') {
    console.log(JSON.stringify(findModel(pos[1] || die('model id required')), null, 2));
  } else if (cmd === 'upload') {
    console.log(await upload(pos[1] || die('file required')));
  } else if (cmd === 'status') {
    const id = pos[1] || die('request id required');
    await finish(await poll(id, Number(opt.timeout || 600)), opt, id);
  } else if (cmd === 'run') {
    const model = findModel(pos[1] || die('model id required'));
    const payload = await buildPayload(model, opt);
    const url = `${BASE}/api/v1/${model.endpoint}`;
    if (opt.dryRun) { console.log(JSON.stringify({ url, payload }, null, 2)); process.exit(0); }
    console.error(`POST ${url}`);
    const sub = await api('POST', url, JSON.stringify(payload), { 'Content-Type': 'application/json' });
    const id = sub.request_id || sub.id;
    if (!id) { await finish(sub, opt, model.id); process.exit(0); }
    console.error(`request_id: ${id}`);
    const isVideo = model.kind.endsWith('v');
    const res = await poll(id, Number(opt.timeout || (isVideo ? 900 : 240)));
    await finish({ id, ...res }, opt, `${model.id}-${id.slice(0, 8)}`);
  } else {
    console.error(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 15).map(l => l.replace(/^\/\/ ?/, '')).join('\n'));
    process.exit(cmd ? 1 : 0);
  }
} catch (e) {
  die(e.message);
}
