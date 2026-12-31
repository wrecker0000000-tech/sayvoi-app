/* Participant screens: profile + consent, then the sentence recorder */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var sb = function () { return SV.sb; };
  var ok = SV.ok;
  SV.views = SV.views || {};

  // Read every row of a query (the server returns at most 1000 per request).
  SV.fetchAll = function (make) {
    var out = [];
    function page(from) {
      return ok(make().range(from, from + 999)).then(function (rows) {
        out = out.concat(rows);
        return rows.length === 1000 ? page(from + 1000) : out;
      });
    }
    return page(0);
  };

  SV.views.member = function (ctx, mid) {
    if (SV._rec) { try { SV._rec.cancel(); } catch (e) { /* ignore */ } SV._rec = null; }
    return ok(sb().from('project_members').select('*').eq('id', mid).maybeSingle()).then(function (m) {
      if (!m) throw new Error(t('not_found'));
      return ok(sb().from('projects').select('*').eq('id', m.project_id).maybeSingle()).then(function (p) {
        if (!p) throw new Error(t('not_found'));
        if (m.role === 'client') return SV.clientView(ctx, m, p);
        return m.consent_at ? recorder(ctx, m, p) : onboarding(ctx, m, p);
      });
    });
  };

  // Staff-only preview: what a brand-new speaker sees in this project. Nothing is read from or written to any person's data.
  SV.views.preview = function (ctx, pid) {
    return ok(sb().from('projects').select('*').eq('id', pid).maybeSingle()).then(function (p) {
      if (!p) throw new Error(t('not_found'));
      var fake = { id: 'preview', project_id: p.id, code: 'PREVIEW', role: 'participant', consent_at: null, _preview: true, _poolLoaded: true, _pool: {} };
      var pctx = { tok: ctx.tok, live: ctx.live, set: function (node) {
        ctx.set(h('div', null, h('div', { class: 'msg info', id: 'pv_banner', style: 'max-width:44rem;margin:0 auto 1rem' }, t('pv_banner'), ' ',
          h('a', { href: '#/p/' + p.id, text: t('pv_exit') })), node));
      } };
      pctx.start = function () { return fake.consent_at ? recorder(pctx, fake, p) : onboarding(pctx, fake, p); };
      fake._next = function () { return recorder(pctx, fake, p); };
      return pctx.start();
    });
  };

  // Owner-only, read-only: see the screen of one real member (speaker or client). Reads with the owner's own permissions; nothing is written.
  SV.views.viewAs = function (ctx, pid, mid) {
    return Promise.all([
      ok(sb().from('project_members').select('*').eq('id', mid).eq('project_id', pid).maybeSingle()),
      ok(sb().from('projects').select('*').eq('id', pid).maybeSingle())
    ]).then(function (r) {
      var m = r[0], p = r[1];
      if (!m || !p) throw new Error(t('not_found'));
      m = Object.assign({}, m, { _ro: true, _poolLoaded: true, _pool: {} });
      var pctx = { tok: ctx.tok, live: ctx.live, set: function (node) {
        ctx.set(h('div', null, h('div', { class: 'msg info', id: 'va_banner', style: 'max-width:44rem;margin:0 auto 1rem' },
          t('va_banner', { who: (m.code || '') + ' ' + (m.email || '') + ' (' + t('role_' + m.role) + ')' }), ' ',
          h('a', { href: '#/p/' + p.id + '/people', text: t('pv_exit') })), node));
      } };
      if (m.role === 'client') return SV.clientView(pctx, m, p);
      return m.consent_at ? recorder(pctx, m, p) : onboarding(pctx, m, p);
    });
  };

  // ---------- profile and consent ----------
  function onboarding(ctx, m, p) {
    var S = p.settings || {}, fields = S.profile_fields || [], inputs = {}, group = (S.pool_group || '').trim();
    // saved details of this participant for the project's group (if the team uses a group)
    if (group && !m._poolLoaded) {
      return ok(sb().rpc('pool_get', { p_group: group })).catch(function () { return {}; }).then(function (d) { m._pool = d || {}; m._poolLoaded = true; return onboarding(ctx, m, p); });
    }
    var saved = m._pool || {}, hasSaved = Object.keys(saved).length > 0;
    var shared = fields.filter(function (f) { return f.client_visible; }).map(function (f) { return f.label; });
    var form = h('form', { class: 'card', novalidate: true, style: 'max-width:36rem;margin-inline:auto' });
    form.appendChild(h('h1', { text: p.name }));
    form.appendChild(h('p', { class: 'muted', text: t('onb_intro') }));
    if (hasSaved) form.appendChild(SV.msg('ok', t('onb_prefilled')));
    fields.forEach(function (f) {
      var inp;
      if (f.key === 'gender') inp = h('select', null, h('option', { value: '', text: '—' }), ['male', 'female', 'other'].map(function (g) { return h('option', { value: g, text: t('g_' + g) }); }));
      else if (f.key === 'age') inp = h('input', { type: 'number', min: 18, max: 99, inputmode: 'numeric' });
      else inp = h('input', { type: 'text', maxlength: 120 });
      inputs[f.key] = inp;
      if (saved[f.key] != null) { try { inp.value = String(saved[f.key]); } catch (e) { /* ignore */ } }
      form.appendChild(SV.field(f.label + (f.required ? ' *' : ''), inp));
    });
    form.appendChild(h('h3', { text: t('consent') }));
    form.appendChild(h('div', { class: 'msg', style: 'white-space:pre-wrap;max-height:14rem;overflow:auto', dir: 'auto', text: S.consent_text || '' }));
    if (shared.length) form.appendChild(h('p', { class: 'muted small', text: t('onb_shared', { list: shared.join(', ') }) }));
    var keep = h('input', { type: 'checkbox', id: 'poolkeep', checked: true });
    var agree = h('input', { type: 'checkbox' }), sig = h('input', { type: 'text', maxlength: 120 });
    form.appendChild(h('label', { class: 'chk', style: 'margin-top:.8rem' }, agree, t('agree')));
    if (group) form.appendChild(h('label', { class: 'chk', style: 'margin-top:.5rem' }, keep, t('pool_keep')));
    form.appendChild(SV.field(t('signature'), sig, t('signature_hint')));
    var btn = h('button', { class: 'btn', type: 'submit', text: t('continue') });
    form.appendChild(h('div', { style: 'margin-top:1rem' }, btn));
    form.addEventListener('submit', SV.run(btn, function () {
      var prof = {}, missing = false;
      fields.forEach(function (f) {
        var v = (inputs[f.key].value || '').trim();
        if (f.required && !v) missing = true;
        if (v) prof[f.key] = f.key === 'age' ? +v : v;
      });
      if (missing) { SV.toast(t('fill_required')); return; }
      if (prof.age != null && prof.age < 18) { SV.toast(t('age_18')); return; }
      if (!agree.checked || !sig.value.trim()) { SV.toast(t('need_consent')); return; }
      if (m._preview) { m.consent_at = new Date().toISOString(); SV.toast(t('pv_saved')); return m._next(); }
      return ok(sb().rpc('submit_profile', { p_member: m.id, p_profile: prof, p_signature: sig.value.trim(), p_agree: true })).then(function () {
        if (group && keep.checked) return ok(sb().rpc('pool_save', { p_group: group, p_data: prof })).catch(function () { /* saving to the pool must never block the participant */ });
      }).then(function () { SV.go('#/m/' + m.id); });
    }));
    if (m._ro) {
      form.querySelectorAll('input,select,button').forEach(function (e) { e.disabled = true; });
      form.insertBefore(SV.msg('warn', t('va_unsigned')), form.firstChild.nextSibling);
    }
    ctx.set(form);
    return Promise.resolve();
  }

  // ---------- recorder ----------
  function micError(e) {
    var n = e && e.name;
    if (!window.isSecureContext) return t('mic_https');
    if (n === 'NotAllowedError' || n === 'SecurityError') return t('mic_denied');
    if (n === 'NotFoundError' || n === 'OverconstrainedError') return t('mic_none');
    return SV.errText(e);
  }

  function recorder(ctx, m, p) {
    var S = p.settings || {}, A = S.audio || {}, maxS = +(A.max_seconds || 10);
    return Promise.all([
      SV.fetchAll(function () { return sb().from('sentences').select('id,position,text').eq('project_id', p.id).order('position'); }),
      m._preview ? Promise.resolve([]) : SV.fetchAll(function () { return sb().from('recordings').select('id,sentence_id,take,status,reason,duration_ms').eq('member_id', m.id).eq('superseded', false).order('created_at'); })
    ]).then(function (r) {
      if (!m._ro) return r;
      return SV.fetchAll(function () { return sb().from('assignments').select('sentence_id').eq('member_id', m.id); }).then(function (a) {
        var mine = {}; a.forEach(function (x) { mine[x.sentence_id] = 1; });
        return [r[0].filter(function (s) { return mine[s.id]; }), r[1]];
      }, function () { return r; });
    }).then(function (r) {
      var recBy = {}; r[1].forEach(function (x) { recBy[x.sentence_id] = x; });
      var items = r[0].map(function (s) { return { s: s, rec: recBy[s.id] || null }; });
      var active = p.status === 'active';
      var cur = 0, state = 'idle', info = null, rec = null, timer = null, t0 = 0;
      var wrap = h('div', { style: 'max-width:44rem;margin-inline:auto' });
      var head = h('div'), stage = h('div'), listBox = h('div');
      wrap.appendChild(head); wrap.appendChild(stage); wrap.appendChild(h('h3', { text: t('all_sentences') })); wrap.appendChild(listBox);

      function needs(it) { return !it.rec || it.rec.status === 'rejected'; }
      function pickNext(from) {
        for (var i = 0; i < items.length; i++) { var k = (from + i) % items.length; if (needs(items[k])) return k; }
        return from % items.length;
      }
      cur = pickNext(0);

      function drawHead() {
        var done = items.filter(function (i) { return i.rec; }).length, acc = items.filter(function (i) { return i.rec && i.rec.status === 'accepted'; }).length;
        var rej = items.filter(function (i) { return i.rec && i.rec.status === 'rejected'; }).length;
        var wait = items.filter(function (i) { return i.rec && i.rec.status === 'submitted'; }).length;
        SV.clear(head).appendChild(h('div', { class: 'card' },
          h('div', { class: 'row between' }, h('b', { text: p.name }), h('span', { class: 'muted ltr', text: m.code || '' })),
          h('div', { class: 'row between small', style: 'margin:.5rem 0 .3rem' }, h('span', { text: t('rec_progress', { a: done, b: items.length }) }), h('span', { class: 'muted', text: t('accepted_n', { n: acc }) })),
          SV.bar(done, items.length),
          wait ? SV.msg('info', t('review_wait_note', { n: wait })) : null,
          rej ? SV.msg('warn', t('rejected_note', { n: rej })) : null,
          !active ? SV.msg('warn', t('project_closed')) : null,
          done === items.length && !rej && items.length ? SV.msg('ok', t('all_done')) : null,
          done === items.length && items.length ? h('div', { class: 'center', style: 'margin-top:.8rem' }, h('a', { class: 'btn', href: '#/', text: t('back_home') })) : null));
      }
      function drawList() {
        SV.clear(listBox);
        var box = h('div', { class: 'list-sent' });
        items.forEach(function (it, i) {
          var st = it.rec ? SV.statusChip(it.rec.status) : SV.chip('', t('st_todo'));
          box.appendChild(h('button', { type: 'button', class: i === cur ? 'on' : '', onclick: function () { if (state === 'recording' || state === 'processing') return; resetTake(); cur = i; drawStage(); drawList(); } },
            h('span', { class: 'n ltr', text: String(it.s.position) }), h('span', { class: 'tx', dir: 'auto', text: it.s.text }), st));
        });
        listBox.appendChild(box);
      }
      function resetTake() { if (info && info.url) URL.revokeObjectURL(info.url); info = null; state = 'idle'; }

      function drawStage() {
        SV.clear(stage);
        if (!items.length) { stage.appendChild(h('div', { class: 'card' }, h('p', { text: t('no_sentences_yet') }))); return; }
        var it = items[cur], card = h('div', { class: 'card' });
        card.appendChild(h('div', { class: 'muted small center', text: t('sentence_n', { a: it.s.position, b: items.length }) }));
        var spc = SV.speedChip(p, it.s.position, true);
        if (spc) card.appendChild(h('div', { class: 'center', style: 'margin-top:.5rem' }, spc));
        card.appendChild(h('div', { class: 'sentence', dir: 'auto', text: it.s.text }));
        if (it.rec) {
          card.appendChild(h('div', { class: 'center' }, SV.statusChip(it.rec.status), it.rec.reason ? h('div', { class: 'msg bad', text: t('reason') + ': ' + it.rec.reason }) : null));
        }
        var ctl = h('div', { class: 'center', style: 'margin-top:1rem' });
        if (m._ro) { ctl.appendChild(h('p', { class: 'muted', text: t('va_ro') })); }
        else if (!active) { ctl.appendChild(h('p', { class: 'muted', text: t('project_closed') })); }
        else if (it.rec && it.rec.status === 'accepted' && state === 'idle') { ctl.appendChild(h('p', { class: 'muted', text: t('accepted_final') })); }
        else if (state === 'idle') {
          ctl.appendChild(h('button', { class: 'btn big', type: 'button', text: it.rec ? t('record_again') : t('record'), onclick: start }));
          ctl.appendChild(h('p', { class: 'muted small', text: t('rec_tip') }));
        } else if (state === 'recording') {
          var meter = h('div', { class: 'meter' }, h('i')), tm = h('div', { class: 'muted ltr', text: '0.0s' });
          rec.onlevel = function (pk) { meter.firstChild.style.width = Math.min(100, pk * 140) + '%'; };
          timer = setInterval(function () { var s = (Date.now() - t0) / 1000; tm.textContent = s.toFixed(1) + 's'; if (s > maxS + 3) stop(); }, 150);
          ctl.appendChild(h('div', null, h('span', { class: 'rec-dot' }), t('recording')));
          ctl.appendChild(meter); ctl.appendChild(tm);
          ctl.appendChild(h('button', { class: 'btn bad big', type: 'button', text: t('stop'), onclick: stop, style: 'margin-top:.8rem' }));
        } else if (state === 'processing') {
          ctl.appendChild(h('p', { class: 'muted', text: t('processing') }));
        } else if (state === 'review' && info) {
          var c = info.check;
          ctl.appendChild(h('audio', { controls: true, src: info.url }));
          ctl.appendChild(h('div', { class: 'muted small', style: 'margin:.4rem 0', text: SV.fmtSec(info.ms) }));
          c.issues.forEach(function (i) { ctl.appendChild(SV.msg(c.blocking ? 'bad' : 'warn', t('iss_' + i))); });
          if (!c.issues.length) ctl.appendChild(SV.msg('ok', t('check_ok')));
          var save = h('button', { class: 'btn big', type: 'button', text: t('save_next'), disabled: c.blocking });
          save.addEventListener('click', SV.run(save, doSave));
          ctl.appendChild(h('div', { class: 'row', style: 'justify-content:center;margin-top:.8rem' }, save,
            h('button', { class: 'btn ghost', type: 'button', text: t('re_record'), onclick: function () { resetTake(); drawStage(); } })));
        } else if (state === 'saving') {
          ctl.appendChild(h('p', { class: 'muted', text: t('saving') }));
        }
        card.appendChild(ctl);
        stage.appendChild(card);
      }

      function start() {
        if (!SV.audio.supported()) { SV.toast(t('mic_unsupported')); return; }
        rec = new SV.audio.Recorder(); SV._rec = rec;
        rec.start(!!A.processing).then(function () { state = 'recording'; t0 = Date.now(); drawStage(); drawList(); })
          .catch(function (e) { SV._rec = null; SV.toast(micError(e)); });
      }
      function stop() {
        if (state !== 'recording') return;
        clearInterval(timer); state = 'processing'; drawStage();
        var rr = rec;
        rr.stop(250).then(function (o) {
          SV._rec = null; var target = +(A.sample_rate || 16000);
          return SV.audio.resample(o.samples, o.rate, target).then(function (res) {
            var chk = SV.audio.analyze(res, target, A);
            chk.recorder = { rate_in: o.rate, processing: !!A.processing, noiseSuppression: o.settings.noiseSuppression, echoCancellation: o.settings.echoCancellation, autoGainControl: o.settings.autoGainControl };
            var bits = [16, 24, 32].indexOf(+A.bit_depth) >= 0 ? +A.bit_depth : 16; chk.bit_depth = bits;
            var blob = SV.audio.toWav(res, target, bits);
            info = { blob: blob, check: chk, rate: target, ms: Math.round(res.length / target * 1000), url: URL.createObjectURL(blob) };
            state = 'review'; drawStage();
          });
        }).catch(function (e) { console.error(e); state = 'idle'; SV.toast(SV.errText(e)); drawStage(); });
      }
      function doSave() {
        var it = items[cur], mine = info; state = 'saving'; drawStage();
        if (m._preview) {
          it.rec = { id: 'preview', sentence_id: it.s.id, take: 1, status: 'submitted', reason: null, duration_ms: mine.ms }; resetTake(); SV.toast(t('pv_saved'));
          cur = pickNext(cur + 1); drawHead(); drawStage(); drawList(); return Promise.resolve();
        }
        var path = p.id + '/' + m.id + '/' + it.s.id + '_' + Date.now() + '.wav';
        return sb().storage.from('recordings').upload(path, mine.blob, { contentType: 'audio/wav', upsert: false }).then(function (u) {
          if (u.error) throw u.error;
          return ok(sb().from('recordings').insert({
            project_id: p.id, member_id: m.id, sentence_id: it.s.id, storage_path: path, duration_ms: mine.ms, sample_rate: mine.rate,
            format: 'wav', size_bytes: mine.blob.size, auto_check: mine.check
          }).select('id,sentence_id,take,status,reason,duration_ms').single());
        }).then(function (row) {
          it.rec = row; resetTake(); SV.toast(t('saved'));
          var nxt = pickNext(cur + 1); cur = nxt; drawHead(); drawStage(); drawList();
        }).catch(function (e) { state = 'review'; drawStage(); throw e; });
      }
      drawHead(); drawStage(); drawList();
      ctx.set(wrap);
    });
  }
})();
