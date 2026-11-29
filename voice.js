// Shafawi: semakan bacaan guna suara (mod "Suara AI").
// Dimuatkan hanya bila pengguna memilih mod suara, supaya app kekal pantas.
(function () {
  const M = self.ShafawiMatch;
  // Model quran-asr-small (Conformer-CTC, MIT). Disemak beberapa kali sesaat pada tetingkap audio pendek.
  const CHECK = 'https://huggingface.co/Abdou/quran-asr-small/resolve/0c2744b9d70aaf45ba574c30c5d318c575258e66/model.int8.onnx';
  const CACHE = 'shafawi-asr-small-v1';
  const SR = 16000, FRAME = 640; // 1 bingkai keluaran model = 40 ms = 640 sampel

  /* ---------- model (Web Worker) ---------- */
  const eng = { state: 'idle', loaded: 0, total: 0, err: '', subs: new Set() };
  let worker = null, rid = 0;
  const waiting = new Map();
  const emit = () => eng.subs.forEach(f => { try { f(eng) } catch (e) {} });

  async function cached() {
    try { const c = await caches.open(CACHE); return !!(await c.match(CHECK)); } catch (e) { return false; }
  }
  function load() {
    if (worker && eng.state !== 'error') return;
    eng.state = 'loading'; eng.err = ''; emit();
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
    worker = new Worker('asr-worker.js', { type: 'module' });
    worker.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') { eng.loaded = m.loaded; eng.total = m.total; emit(); }
      if (m.type === 'ready') { eng.state = 'ready'; try { localStorage.setItem('thebook.asr', '1'); } catch (e) {} emit(); }
      if (m.type === 'result' || (m.type === 'error' && waiting.has(m.id))) {
        const f = waiting.get(m.id); waiting.delete(m.id); f && f(m);
      } else if (m.type === 'error') { eng.state = 'error'; eng.err = m.msg; emit(); }
    };
    worker.onerror = e => { eng.state = 'error'; eng.err = (e && e.message) || 'Pekerja AI gagal dimulakan'; emit(); };
    worker.postMessage({ type: 'load' });
  }
  function transcribe(audio) {
    return new Promise(res => { const id = ++rid; waiting.set(id, res); worker.postMessage({ type: 'run', id, audio }, [audio.buffer]); });
  }

  /* ---------- rakaman mikrofon ---------- */
  // Penyemak satu sesi bacaan. exp = senarai perkataan mushaf yang dijangka.
  // opts.lead = perkataan ayat soalan: jika pengguna mengulang ayat soalan dahulu, ia diabaikan.
  function Session(exp, opts) {
    const s = { conf: 0, base: 0, err: null, mistakes: 0, running: false, busy: false, lastMs: 0 };
    let ctx, src, proc, stream, timer;
    let buf = new Float32Array(SR * 120), len = 0;
    let fin = false, segStart = 0, lastPass = 0, pendKey = '', pendAt = 0, capped = false, speechAt = -1, noise = 0.004, ratio = 1, tail = null;
    const FR = 480; let frAcc = 0, frN = 0; // VAD setiap 30ms
    const update = () => opts.onUpdate && opts.onUpdate(s);

    function push(x) {
      if (len + x.length > buf.length) { const nb = new Float32Array(buf.length * 2); nb.set(buf.subarray(0, len)); buf = nb; }
      buf.set(x, len);
      for (let i = 0; i < x.length; i++) {
        frAcc += x[i] * x[i];
        if (++frN === FR) {
          const rms = Math.sqrt(frAcc / FR); frAcc = 0; frN = 0;
          // Paras bunyi latar: turun cepat, naik perlahan, supaya bahagian perlahan dalam bacaan
          // yang panjang tidak menaikkan paras ini sehingga suara dianggap senyap.
          if (rms > Math.min(0.04, Math.max(0.012, noise * 3.2))) speechAt = len + i;
          else noise = rms < noise ? noise * 0.8 + rms * 0.2 : noise * 0.995 + rms * 0.005;
        }
      }
      len += x.length;
    }
    // Turunkan kadar sampel ke 16 kHz (purata ringkas).
    function down(inp) {
      const n = Math.floor(inp.length / ratio), out = new Float32Array(n);
      for (let i = 0; i < n; i++) { let a = 0; const st = Math.floor(i * ratio), en = Math.floor((i + 1) * ratio); for (let k = st; k < en; k++) a += inp[k]; out[i] = a / Math.max(1, en - st); }
      return out;
    }

    async function start() {
      // Mula (atau sambung) rakaman. AudioContext dicipta segera dalam ketikan supaya iOS benarkan audio.
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const resumed = ctx.resume();
      len = 0; segStart = 0; lastPass = 0; speechAt = -1; pendKey = ''; tail = null; capped = false; frAcc = 0; frN = 0; fin = false;
      s.base = s.err ? s.err.pos : s.conf;
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      await resumed;
      ratio = ctx.sampleRate / SR;
      src = ctx.createMediaStreamSource(stream);
      proc = ctx.createScriptProcessor(2048, 1, 1);
      proc.onaudioprocess = e => { if (s.running) push(down(e.inputBuffer.getChannelData(0))); };
      src.connect(proc); proc.connect(ctx.destination);
      s.running = true; update();
      timer = setInterval(tick, 100);
    }
    function stop() {
      const wasOn = s.running;
      s.running = false; clearInterval(timer);
      try { proc && proc.disconnect(); src && src.disconnect(); } catch (e) {}
      try { stream && stream.getTracks().forEach(t => t.stop()); } catch (e) {}
      try { ctx && ctx.state !== 'closed' && ctx.close(); } catch (e) {}
      proc = src = stream = ctx = null;
      // Semak baki bacaan yang belum disahkan.
      if (wasOn && speechAt >= segStart && eng.state === 'ready') { if (s.busy) fin = true; else pass(len, true); }
      update();
    }
    // Pengguna tekan "AI salah dengar": terima perkataan yang ditanda sebagai betul.
    function accept() {
      if (!s.err) return;
      s.conf = s.base = s.err.pos + 1; s.err = null; s.mistakes = Math.max(0, s.mistakes - 1); pendKey = ''; segStart = len; capped = false;
      update();
    }

    function tick() {
      if (!s.running || s.busy || eng.state !== 'ready') return;
      const end = len;
      if (speechAt < segStart) return;                 // tiada suara dalam tetingkap ini
      const paused = end - speechAt > SR * 0.6;          // berhenti seketika (waqaf / tarik nafas)
      if (end - segStart < SR * 0.3) return;
      if (paused && lastPass > speechAt && end - lastPass < SR * 2) return; // sudah disemak selepas berhenti (semak semula setiap 2 s untuk berjaga-jaga)
      if (!paused && end - lastPass < SR * 0.2) return;
      if (end - segStart > SR * 14) { segStart = end - SR * 14; capped = true; } // jangan biar tetingkap terlalu panjang (titik mula tidak lagi diketahui)
      pass(end, paused);
    }

    async function pass(end, paused) {
      s.busy = true; lastPass = end;
      const from = segStart, audio = buf.slice(from, end);
      const m = await transcribe(audio);
      s.busy = false;
      if (m.type === 'error') { fin = false; opts.onError && opts.onError(m.msg); return; }
      if (from !== segStart) return;                     // tetingkap berubah semasa memproses
      s.lastMs = m.ms;
      let W = strip(m.words || []);
      // Baris hujung perkataan sebelum potongan (contoh ـزُ) kadang didengar sebagai و di depan
      // perkataan pertama tetingkap: والغفور untuk ٱلۡغَفُورُ. Buang و itu jika tanpanya perkataan sepadan.
      if (W.length && exp[s.base] && /^[وف]./.test(W[0].w) && !M.same(W[0].w, exp[s.base]) && M.same(W[0].w.slice(1), exp[s.base]))
        W = [{ ...W[0], w: W[0].w.slice(1) }, ...W.slice(1)];
      const hyp = W.map(w => w.w);
      let r = M.align(hyp, exp, s.base);
      // Perkataan pertama tetingkap ialah perkataan yang sudah disahkan (konteks bunyi). Jika ia
      // tidak didengar, atau terdengar lain kerana dipotong, jangan kira sebagai salah: cuba tanpanya.
      // Juga bila perkataan pertama tetingkap herot kerana dipotong di tengah (contoh عند الله -> تالله).
      if (r.err && (capped || r.err.pos < s.conf || r.err.hi === 0 || (from > 0 && W[r.err.hi].s * FRAME < SR))) r = best(hyp, s.base, Math.max(s.base, s.conf) + (capped ? 15 : 0), 2, r);
      if (r.err && r.err.pos < s.conf) r.err = null;
      // Perkataan "stabil" = bukan perkataan terakhir yang mungkin belum habis dibaca.
      // Perkataan terakhir juga stabil jika tiada huruf baru didengar selama 0.5 s selepasnya
      // (contoh mad panjang di hujung ayat sebelum ayat seterusnya dibaca tanpa berhenti).
      // Hanya untuk perkataan yang sepadan: perkataan separuh dibaca (mad panjang) tidak dikira salah.
      const stable = i => paused || i < hyp.length - 1;
      // ...atau perkataan terakhir yang sama sudah sepadan selama 1.2 s (model kadang memanjangkan
      // huruf akhir sehingga hujung tetingkap, contoh ر dalam ٱلۡغَفُورُ).
      const tm = r.matched.length && r.matched[r.matched.length - 1];
      if (!tm || tm.i !== hyp.length - 1) tail = null;
      else if (!tail || tail.j !== tm.j) tail = { j: tm.j, at: end };
      const settled = (i, j) => stable(i) || (j != null && M.exact(hyp[i], exp[j])) || (m.T - 1 - (W[i].l ?? W[i].e)) * FRAME >= SR * 0.5 || (tail && i === tm.i && end - tail.at >= SR * 1.2);
      const cutAt = i => from + Math.min((W[i].e + 3), i + 1 < W.length ? W[i + 1].s : Infinity, m.T) * FRAME;
      // Perkataan salah mesti jauh sekurang-kurangnya 1.2 s dari hujung audio: 1-2 perkataan terakhir
      // dalam tetingkap selalu didengar herot kerana bunyinya belum habis (contoh في الارض -> فيالود, atau mad panjang وَإِنَّمَآ -> وان).
      const firm = i => paused || (i < hyp.length - 1 && (m.T - 1 - W[i].e) * FRAME >= SR * 1.2);
      let unsure = false;
      if (r.err && firm(r.err.hi)) {
        const key = r.err.pos + '|' + M.skel(r.err.heard);
        // Kesalahan mesti kekal sama selama 2 s audio baru (mad panjang seperti وَإِنَّمَآ didengar
        // sebagai وان sehingga madnya habis), atau pengguna berhenti membaca.
        if (paused || (key === pendKey && end - pendAt >= SR * 2)) {
          // Sebelum menanda salah, dengar semula dengan konteks 6 s lebih panjang: potongan tetingkap
          // kadang merosakkan bunyi awal perkataan (contoh فطور didengar سطور).
          if (!(s.err && s.err.pos === r.err.pos)) {
            s.busy = true;
            const wf = Math.max(0, from - SR * 6), m2 = await transcribe(buf.slice(wf, end));
            s.busy = false;
            if (from !== segStart) return;
            if (m2.type !== 'error') {
              const h2 = strip(m2.words || []).map(w => w.w);
              const r2 = best(h2, Math.max(0, s.conf - 6), s.conf, 4, null);
              if (r2 && r2.matched.some(x => x.j === r.err.pos)) {      // perkataan itu sebenarnya betul
                for (const x of r2.matched) if ((paused || x.i < h2.length - 1) && x.j + 1 > s.conf) s.conf = x.j + 1;
                if (s.err && s.conf > s.err.pos) s.err = null;
                if (paused && !r2.err) { segStart = end; s.base = s.conf; capped = false; }
                pendKey = ''; update(); fin = false; return;
              }
              // Konteks panjang tidak mendengar perkataan salah yang sama: belum pasti, tunggu
              // (tetapi masih sahkan perkataan betul sebelum itu di bawah).
              if (!(r2 && r2.err && r2.err.pos === r.err.pos)) unsure = true;
            }
          }
          if (!unsure) {
          s.conf = Math.max(s.conf, r.err.pos);
          if (!s.err || s.err.pos !== r.err.pos) s.mistakes++; // satu kesalahan sekali sahaja bagi setiap perkataan
          s.err = { pos: r.err.pos, heard: r.err.heard, at: Date.now() };
          s.base = r.err.pos; segStart = Math.min(end, cutAt(r.err.hi)); pendKey = ''; capped = false;
          update(); fin = false; return;
          }
        }
        if (key !== pendKey) { pendKey = key; pendAt = end; }
      } else if (!r.err) pendKey = '';
      // Sahkan perkataan stabil yang sepadan, kemudian potong tetingkap selepas perkataan itu.
      // Tetingkap baru bermula pada perkataan terakhir yang disahkan, supaya model masih dengar
      // permulaan perkataan seterusnya dengan sempurna (memotong tepat di hujung perkataan merosakkan bunyi).
      // Model perlukan konteks: simpan sekurang-kurangnya 3 s audio dalam tetingkap (beberapa perkataan
      // yang sudah disahkan), kerana tetingkap pendek membuat model tersalah dengar.
      let last = null, prev = null;
      const ok = r.matched.filter(x => settled(x.i, x.j));
      if (ok.length) last = ok[ok.length - 1];
      for (let k = ok.length - 2; k >= 0; k--) if (end - cutAt(ok[k].i) >= SR * 3) { prev = ok[k]; break; }
      if (last) {
        if (last.j + 1 > s.conf) s.conf = last.j + 1;
        if (s.err && s.conf > s.err.pos) s.err = null;
        if (paused && !r.err) { segStart = end; s.base = last.j + 1; capped = false; }
        else if (prev) { segStart = Math.min(end, cutAt(prev.i)); s.base = prev.j + 1; capped = false; }
      } else if (paused && !r.err) { segStart = end; s.base = s.conf; capped = false; }
      update();
      // Mikrofon dimatikan semasa AI sedang memproses: semak baki audio terakhir.
      if (fin && !s.running) { fin = false; if (len > segStart && speechAt >= segStart) pass(len, true); }
    }

    // Jajaran terbaik bagi beberapa titik mula (b = lo..hi) dan buang d perkataan pertama yang terpotong.
    function best(hyp, lo, hi, dmax, r) {
      const score = x => !x ? -1 : x.matched.length * 2 + (x.err ? 0 : 1); // paling banyak perkataan sepadan
      for (let b = lo; b <= hi; b++) for (let d = 0; d <= dmax && d < Math.max(1, hyp.length); d++) {
        const t = M.align(hyp.slice(d), exp, b), sh = x => ({ ...x, i: x.i + d });
        const c = { ...t, matched: t.matched.map(sh), err: t.err && { ...t.err, hi: t.err.hi + d } };
        if (score(c) > score(r)) r = c;
      }
      return r;
    }

    // Buang isti'azah / basmalah di awal bacaan (contoh bila ayat seterusnya ialah awal surah).
    const PRE = [['اعوذ', 'بالله', 'من', 'الشيطان', 'الرجيم'], ['بسم', 'الله', 'الرحمن', 'الرحيم']].map(a => a.map(M.skel));
    const LEAD = (opts.lead || []);
    function strip(W) {
      if (s.base !== 0 || !W.length) return W;
      let k = 0;
      const at = i => W[i] && M.skel(W[i].w);
      for (const p of PRE) {
        if (exp.length >= p.length && p.every((w, i) => M.skel(exp[i]) === w)) continue; // ayat itu sendiri bermula dengan lafaz ini
        if (p.every((w, i) => at(k + i) === w)) k += p.length;
      }
      // Pengguna mengulang ayat soalan (atau hujungnya) sebelum menyambung: abaikan.
      if (LEAD.length && W[k] && !M.same(W[k].w, exp[0])) {
        const p0 = LEAD.findIndex(w => M.same(W[k].w, w));
        if (p0 >= 0) { let q = p0; while (k < W.length && q < LEAD.length && M.same(W[k].w, LEAD[q])) { k++; q++; } }
      }
      return W.slice(k);
    }

    // Untuk ujian: suap audio 16 kHz terus tanpa mikrofon.
    s.startFeed = () => { len = 0; segStart = 0; lastPass = 0; speechAt = -1; pendKey = ''; tail = null; capped = false; s.base = s.err ? s.err.pos : s.conf; s.running = true; update(); timer = setInterval(tick, 100); };
    s.feed = x => { if (s.running) push(x); };
    s.start = start; s.stop = stop; s.accept = accept;
    return s;
  }

  self.ShafawiVoice = { eng, cached, load, Session, sizeMB: 48 };
})();
