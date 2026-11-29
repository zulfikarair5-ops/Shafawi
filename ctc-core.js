// Shafawi: ciri audio (log-mel 80 Kaldi) dan nyahkod CTC untuk model quran-asr-small.
// Sama seperti features.py model (25 ms tetingkap povey, anjakan 10 ms, pra-penekanan 0.97, FFT 512).
const SR = 16000, SHIFT = 160, LEN = 400, NFFT = 512, BINS = 80, EPS = 1.1920928955078125e-7;
const melf = f => 1127 * Math.log(1 + f / 700);
const BANKS = (() => {
  const lo = melf(20), hi = melf(SR / 2 - 400), d = (hi - lo) / (BINS + 1), w = SR / NFFT, out = [];
  for (let b = 0; b < BINS; b++) {
    const l = lo + b * d, c = lo + (b + 1) * d, r = lo + (b + 2) * d, ws = [];
    let st = -1;
    for (let i = 0; i < NFFT / 2; i++) {
      const m = melf(w * i);
      if (m > l && m < r) { if (st < 0) st = i; ws.push(m <= c ? (m - l) / (c - l) : (r - m) / (r - c)); }
    }
    out.push({ st, w: Float32Array.from(ws) });
  }
  return out;
})();
const WIN = Float32Array.from({ length: LEN }, (_, n) => Math.pow(0.5 - 0.5 * Math.cos(2 * Math.PI * n / (LEN - 1)), 0.85));
// FFT kompleks radix-2 di tempat
const REV = new Uint16Array(NFFT), COS = new Float32Array(NFFT / 2), SIN = new Float32Array(NFFT / 2);
for (let i = 0, bits = Math.log2(NFFT); i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); REV[i] = r; }
for (let i = 0; i < NFFT / 2; i++) { COS[i] = Math.cos(-2 * Math.PI * i / NFFT); SIN[i] = Math.sin(-2 * Math.PI * i / NFFT); }
function fft(re, im) {
  for (let i = 0; i < NFFT; i++) { const j = REV[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= NFFT; size <<= 1) {
    const half = size >> 1, step = NFFT / size;
    for (let i = 0; i < NFFT; i += size) for (let k = 0; k < half; k++) {
      const a = i + k, b = a + half, c = COS[k * step], s = SIN[k * step];
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
export function fbank(wave) {
  const n = wave.length, T = Math.floor((n + SHIFT / 2) / SHIFT), out = new Float32Array(T * BINS);
  const re = new Float32Array(NFFT), im = new Float32Array(NFFT), fr = new Float32Array(LEN), pw = new Float32Array(NFFT / 2);
  for (let t = 0; t < T; t++) {
    const s0 = t * SHIFT + SHIFT / 2 - LEN / 2;
    let mean = 0;
    for (let k = 0; k < LEN; k++) {
      let idx = s0 + k;
      if (idx < 0) idx = -idx - 1; else if (idx >= n) idx = 2 * n - 1 - idx;
      idx = Math.min(Math.max(idx, 0), n - 1);
      fr[k] = wave[idx]; mean += fr[k];
    }
    mean /= LEN;
    for (let k = 0; k < LEN; k++) fr[k] -= mean;
    re[0] = fr[0] * (1 - 0.97) * WIN[0];
    for (let k = 1; k < LEN; k++) re[k] = (fr[k] - 0.97 * fr[k - 1]) * WIN[k];
    re.fill(0, LEN); im.fill(0);
    fft(re, im);
    for (let k = 0; k < NFFT / 2; k++) pw[k] = re[k] * re[k] + im[k] * im[k];
    for (let b = 0; b < BINS; b++) {
      const { st, w } = BANKS[b]; let e = 0;
      for (let k = 0; k < w.length; k++) e += w[k] * pw[st + k];
      out[t * BINS + b] = Math.log(Math.max(e, EPS));
    }
  }
  return { data: out, T };
}
// Nyahkod CTC tamak: pulangkan perkataan dengan bingkai mula/akhir (1 bingkai = 40 ms).
// l = bingkai huruf baru terakhir (huruf yang dipanjangkan, contoh mad, tidak mengubahnya).
export function ctcWords(lp, Tout, V, tokens) {
  const words = []; let cur = '', st = -1, en = -1, lc = -1, prev = 0;
  for (let t = 0; t < Tout; t++) {
    let best = 0, bv = -Infinity;
    for (let v = 0; v < V; v++) { const x = lp[t * V + v]; if (x > bv) { bv = x; best = v; } }
    if (best !== prev && best !== 0) {
      const ch = tokens[best];
      if (ch === '▁') { if (cur) words.push({ w: cur, s: st, e: en, l: lc }); cur = ''; st = -1; }
      else { if (!cur) st = t; cur += ch; en = t; lc = t; }
    } else if (best === prev && best !== 0 && tokens[best] !== '▁') en = t;
    prev = best;
  }
  if (cur) words.push({ w: cur, s: st, e: en, l: lc });
  return words;
}
