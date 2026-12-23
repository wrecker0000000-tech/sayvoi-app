/* Browser recorder: raw PCM capture, resample to the project's rate, WAV encode, automatic quality checks */
(function () {
  var SV = window.SV = window.SV || {};
  var A = SV.audio = {};

  A.supported = function () {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && (window.AudioContext || window.webkitAudioContext));
  };

  function Recorder() { this.chunks = []; this.len = 0; this.onlevel = null; }
  A.Recorder = Recorder;

  // processing=false keeps the audio raw (no noise suppression, echo cancellation or auto gain).
  Recorder.prototype.start = function (processing) {
    var self = this;
    processing = !!processing;
    var constraints = { audio: { channelCount: 1, echoCancellation: processing, noiseSuppression: processing, autoGainControl: processing } };
    return navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
      self.stream = stream;
      var AC = window.AudioContext || window.webkitAudioContext;
      self.ctx = new AC();
      var ready = self.ctx.state === 'suspended' && self.ctx.resume ? self.ctx.resume() : Promise.resolve();
      return ready.then(function () {
        self.rate = self.ctx.sampleRate;
        self.src = self.ctx.createMediaStreamSource(stream);
        self.node = self.ctx.createScriptProcessor(4096, 1, 1);
        self.node.onaudioprocess = function (e) {
          var d = e.inputBuffer.getChannelData(0), peak = 0;
          self.chunks.push(new Float32Array(d)); self.len += d.length;
          for (var i = 0; i < d.length; i += 8) { var v = Math.abs(d[i]); if (v > peak) peak = v; }
          if (self.onlevel) self.onlevel(peak);
        };
        self.src.connect(self.node);
        self.node.connect(self.ctx.destination); // output stays silent: we never copy input to output
        var s = stream.getAudioTracks()[0];
        self.settings = s && s.getSettings ? s.getSettings() : {};
      });
    });
  };

  // Stops after a short tail so the last word is not cut off.
  Recorder.prototype.stop = function (tailMs) {
    var self = this;
    return new Promise(function (res) { setTimeout(res, tailMs == null ? 250 : tailMs); }).then(function () {
      try { self.node.disconnect(); self.src.disconnect(); } catch (e) { /* ignore */ }
      self.node.onaudioprocess = null;
      self.stream.getTracks().forEach(function (t) { t.stop(); });
      var out = new Float32Array(self.len), o = 0;
      self.chunks.forEach(function (c) { out.set(c, o); o += c.length; });
      var rate = self.rate;
      try { self.ctx.close(); } catch (e) { /* ignore */ }
      self.chunks = []; self.len = 0;
      return { samples: out, rate: rate, settings: self.settings || {} };
    });
  };
  Recorder.prototype.cancel = function () {
    try { this.node.onaudioprocess = null; this.node.disconnect(); this.src.disconnect(); } catch (e) { /* ignore */ }
    if (this.stream) this.stream.getTracks().forEach(function (t) { t.stop(); });
    try { this.ctx.close(); } catch (e) { /* ignore */ }
  };

  function linear(data, from, to) {
    var n = Math.max(1, Math.floor(data.length * to / from)), out = new Float32Array(n), ratio = from / to;
    for (var i = 0; i < n; i++) {
      var a = Math.floor(i * ratio), b = Math.min(data.length, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      var s = 0; for (var j = a; j < b; j++) s += data[j];
      out[i] = s / (b - a);
    }
    return out;
  }
  A.resample = function (data, from, to) {
    if (from === to) return Promise.resolve(data);
    var OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OAC) return Promise.resolve(linear(data, from, to));
    try {
      var n = Math.max(1, Math.ceil(data.length * to / from));
      var oc = new OAC(1, n, to), buf = oc.createBuffer(1, data.length, from);
      buf.getChannelData(0).set(data);
      var src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start(0);
      var p = oc.startRendering();
      if (p && p.then) return p.then(function (b) { return b.getChannelData(0); }).catch(function () { return linear(data, from, to); });
      return new Promise(function (res) { oc.oncomplete = function (e) { res(e.renderedBuffer.getChannelData(0)); }; });
    } catch (e) { return Promise.resolve(linear(data, from, to)); }
  };

  // Mono WAV. bits = 16 or 24 (integer PCM) or 32 (IEEE float).
  A.toWav = function (f32, rate, bits) {
    bits = bits === 24 || bits === 32 ? bits : 16;
    var n = f32.length, bps = bits / 8, dataLen = n * bps, flt = bits === 32, hdr = flt ? 58 : 44;
    var buf = new ArrayBuffer(hdr + dataLen), v = new DataView(buf), o = 0, i;
    function str(s) { for (var k = 0; k < s.length; k++) v.setUint8(o++, s.charCodeAt(k)); }
    function u32(x) { v.setUint32(o, x, true); o += 4; }
    function u16(x) { v.setUint16(o, x, true); o += 2; }
    str('RIFF'); u32(hdr - 8 + dataLen); str('WAVE');
    str('fmt '); u32(flt ? 18 : 16); u16(flt ? 3 : 1); u16(1); u32(rate); u32(rate * bps); u16(bps); u16(bits); if (flt) u16(0);
    if (flt) { str('fact'); u32(4); u32(n); }
    str('data'); u32(dataLen);
    for (i = 0; i < n; i++) {
      var x = Math.max(-1, Math.min(1, f32[i]));
      if (bits === 16) { v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7FFF, true); o += 2; }
      else if (bits === 24) {
        var q = Math.round(x < 0 ? x * 0x800000 : x * 0x7FFFFF); if (q < 0) q += 0x1000000;
        v.setUint8(o, q & 255); v.setUint8(o + 1, (q >> 8) & 255); v.setUint8(o + 2, (q >> 16) & 255); o += 3;
      } else { v.setFloat32(o, x, true); o += 4; }
    }
    return new Blob([buf], { type: 'audio/wav' });
  };

  // Automatic checks. "blocking" issues must be fixed by re-recording; the rest are warnings.
  A.analyze = function (f32, rate, spec) {
    spec = spec || {};
    var n = f32.length, dur = n / rate, peak = 0, sq = 0, clip = 0, i;
    for (i = 0; i < n; i++) { var a = Math.abs(f32[i]); if (a > peak) peak = a; sq += a * a; if (a >= 0.99) clip++; }
    var rmsDb = 20 * Math.log10(Math.sqrt(sq / Math.max(1, n)) + 1e-9);
    var fl = Math.max(1, Math.round(rate * 0.02)), frames = [];
    for (i = 0; i + fl <= n; i += fl) {
      var s = 0; for (var j = i; j < i + fl; j++) s += f32[j] * f32[j];
      frames.push(20 * Math.log10(Math.sqrt(s / fl) + 1e-9));
    }
    var sorted = frames.slice().sort(function (x, y) { return x - y; });
    var noiseDb = sorted.length ? sorted[Math.floor(sorted.length * 0.1)] : -100;
    var thr = Math.max(noiseDb + 10, -50), first = -1, last = -1;
    frames.forEach(function (d, k) { if (d > thr) { if (first < 0) first = k; last = k; } });
    var lead = first < 0 ? dur * 1000 : first * 20, trail = first < 0 ? 0 : (frames.length - 1 - last) * 20;
    var r = {
      duration_s: +dur.toFixed(2), peak: +peak.toFixed(3), rms_db: +rmsDb.toFixed(1), noise_db: +noiseDb.toFixed(1),
      clip_ratio: +(clip / Math.max(1, n)).toFixed(5), lead_ms: Math.round(lead), trail_ms: Math.round(trail), issues: []
    };
    var min = spec.min_seconds != null ? +spec.min_seconds : 0.5, max = spec.max_seconds != null ? +spec.max_seconds : 10;
    if (peak < 0.01 || rmsDb < -60) r.issues.push('silent');
    if (dur < min) r.issues.push('too_short');
    if (dur > max) r.issues.push('too_long');
    r.blocking = r.issues.length > 0;
    if (!r.blocking) {
      if (rmsDb < -38 || peak < 0.08) r.issues.push('too_quiet');
      if (r.clip_ratio > 0.002) r.issues.push('clipped');
      if (noiseDb > -40) r.issues.push('noisy');
      if (r.lead_ms + r.trail_ms > 3000) r.issues.push('long_silence');
    }
    return r;
  };
})();
