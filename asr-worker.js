// Shafawi: pekerja latar untuk model AI bacaan Quran "quran-asr-small" (Conformer-CTC, 33M parameter,
// lesen MIT). Model kecil ini menulis huruf rasm Uthmani dan cukup pantas untuk disemak beberapa kali
// sesaat dalam telefon. Semua berjalan dalam telefon; audio tidak dihantar ke mana-mana.
import * as ort from 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.mjs';
import { fbank, ctcWords } from './ctc-core.js';

ort.env.wasm.wasmPaths = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/';
ort.env.wasm.numThreads = 1;

const BASE = 'https://huggingface.co/Abdou/quran-asr-small/resolve/0c2744b9d70aaf45ba574c30c5d318c575258e66/';
const CACHE = 'shafawi-asr-small-v1';
const MODEL_BYTES = 36.1e6;
let sess = null, tokens = null, loading = null;

// Muat turun sekali, simpan dalam Cache Storage, laporkan kemajuan.
async function getFile(name, prog) {
  const c = await caches.open(CACHE), url = BASE + name;
  const hit = await c.match(url);
  if (hit) return hit.arrayBuffer();
  const res = await fetch(url);
  if (!res.ok) throw new Error('Muat turun gagal (' + res.status + ')');
  const total = +res.headers.get('content-length') || (name.endsWith('.onnx') ? MODEL_BYTES : 0);
  const rd = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; prog && prog(got, total); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  await c.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } }));
  return buf.buffer;
}

async function load() {
  if (sess) return;
  if (!loading) loading = (async () => {
    tokens = (await (await getFile('tokens.txt').then(b => new Response(b))).text()).trim().split('\n').map(l => l.split(' ')[0]);
    const model = await getFile('model.int8.onnx', (a, b) => postMessage({ type: 'progress', loaded: a, total: b }));
    sess = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    await run(new Float32Array(8000)); // panaskan enjin
    // Buang model Whisper lama (127 MB) jika ada, supaya ruang telefon dikembalikan.
    caches.delete('transformers-cache').catch(() => {});
  })();
  try { await loading; } catch (e) { loading = null; throw e; }
}

async function run(audio) {
  const f = fbank(audio);
  if (f.T < 8) return { words: [], T: 0 };
  const o = await sess.run({
    x: new ort.Tensor('float32', f.data, [1, f.T, 80]),
    x_lens: new ort.Tensor('int64', BigInt64Array.from([BigInt(f.T)]), [1]),
  });
  const lp = o.log_probs, T = lp.dims[1];
  return { words: ctcWords(lp.data, T, lp.dims[2], tokens), T };
}

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(); postMessage({ type: 'ready' }); }
    if (m.type === 'run') {
      await load();
      const t0 = performance.now(), r = await run(m.audio);
      postMessage({ type: 'result', id: m.id, words: r.words, T: r.T, ms: Math.round(performance.now() - t0) });
    }
  } catch (err) {
    postMessage({ type: 'error', id: m.id, msg: String(err && err.message || err) });
  }
};
