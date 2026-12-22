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

  A.toWav = function (f32, rate) {
    var n = f32.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, n * 2, true);
    for (var i = 0, o = 44; i < n; i++, o += 2) {
      var s = Math.max(-1, Math.min(1, f32[i]));
      v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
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
