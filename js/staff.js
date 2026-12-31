/* Staff screens: new project, project tabs (overview, sentences, people, review, settings), team */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var sb = function () { return SV.sb; };
  SV.views = SV.views || {};
  SV.tabs = SV.tabs || {};
  var ok = SV.ok;

  function count(q) { return q.then(function (r) { if (r.error) throw r.error; return r.count || 0; }); }
  function inChunks(arr, n) { var o = []; for (var i = 0; i < arr.length; i += n) o.push(arr.slice(i, i + n)); return o; }
  SV.inChunks = inChunks;

  // ---------- new project ----------
  SV.views.newProject = function (ctx) {
    var name = h('input', { type: 'text', maxlength: 120 }), lang = h('input', { type: 'text', placeholder: 'Arabic' }),
      dia = h('input', { type: 'text', placeholder: 'Egyptian' }), target = h('input', { type: 'number', min: 1 }),
      per = h('input', { type: 'number', min: 1 }), dl = h('input', { type: 'date' });
    var btn = h('button', { class: 'btn', type: 'submit', text: t('create') });
    var form = h('form', { class: 'card', style: 'max-width:34rem', onsubmit: SV.run(btn, function () {
      if (!name.value.trim()) { SV.toast(t('name_required')); return; }
      var row = {
        org_id: SV.profile.org_id, name: name.value.trim(), language: lang.value.trim() || null, dialect: dia.value.trim() || null,
        target_participants: target.value ? +target.value : null, sentences_per_participant: per.value ? +per.value : null,
        deadline: dl.value || null, created_by: SV.user.id
      };
      return ok(sb().from('projects').insert(row).select('id').single()).then(function (p) { SV.go('#/p/' + p.id + '/sentences'); });
    }) },
      h('h1', { text: t('new_project') }), SV.field(t('project_name'), name), SV.field(t('language'), lang), SV.field(t('dialect'), dia),
      SV.field(t('target_participants'), target), SV.field(t('sentences_per_participant'), per, t('per_hint')),
      SV.field(t('deadline'), dl), h('div', { style: 'margin-top:1rem' }, btn));
    ctx.set(form);
  };

  // ---------- project shell ----------
  SV.views.project = function (ctx, id, tab) {
    return ok(sb().from('projects').select('*').eq('id', id).maybeSingle()).then(function (p) {
      if (!p) throw new Error(t('not_found'));
      var owner = SV.isOwner();
      var names = owner ? ['overview', 'staffing', 'sentences', 'people', 'review', 'deliveries', 'settings'] : ['overview', 'review'];
      if (names.indexOf(tab) < 0) tab = 'overview';
      var bar = h('div', { class: 'tabs' }, names.map(function (n) {
        return h('a', { href: '#/p/' + id + '/' + n, class: n === tab ? 'on' : '', text: t('tab_' + n) });
      }));
      var body = h('div', null, h('p', { class: 'muted', text: '…' }));
      ctx.set(h('div', null,
        h('div', { class: 'row between' }, h('h1', { text: p.name }), SV.statusChip(p.status)),
        h('div', { class: 'muted small', style: 'margin:-.6rem 0 1rem', text: [p.language, p.dialect].filter(Boolean).join(' · ') }),
        bar, body));
      return SV.tabs[tab](body, p, ctx).catch(function (e) {
        console.error(e); SV.clear(body).appendChild(SV.msg('bad', SV.errText(e)));
      });
    });
  };

  // ---------- overview ----------
  SV.tabs.overview = function (body, p) {
    return Promise.all([
      ok(sb().rpc('project_summary', { p_project: p.id })),
      ok(sb().rpc('member_progress', { p_project: p.id })),
      count(sb().from('sentences').select('id', { count: 'exact', head: true }).eq('project_id', p.id))
    ]).then(function (r) {
      var s = r[0], rows = r[1], nSent = r[2], el = h('div');
      if (SV.isOwner() && !nSent) el.appendChild(h('div', { class: 'msg warn' }, t('todo_sentences'), ' ', h('a', { href: '#/p/' + p.id + '/sentences', text: t('tab_sentences') })));
      if (SV.isOwner() && !s.participants) el.appendChild(h('div', { class: 'msg warn' }, t('todo_people'), ' ', h('a', { href: '#/p/' + p.id + '/people', text: t('tab_people') })));
      el.appendChild(h('div', { style: 'margin-bottom:.8rem' }, h('a', { class: 'btn ghost small', id: 'pv_open', href: '#/p/' + p.id + '/preview', text: t('pv_btn') })));
      el.appendChild(h('div', { class: 'grid' },
        SV.stat(s.participants + (p.target_participants ? ' / ' + p.target_participants : ''), t('st_participants')),
        SV.stat(s.signed, t('st_signed')), SV.stat(nSent, t('st_sentences')), SV.stat(s.recordings, t('st_recordings')),
        SV.stat(s.waiting, t('st_waiting')), SV.stat(s.accepted, t('st_accepted_n')), SV.stat(s.rejected, t('st_rejected_n'))));
      el.appendChild(h('h2', { text: t('progress') }));
      var filter = h('input', { type: 'search', placeholder: t('filter_code'), style: 'max-width:16rem' });
      var exp = h('button', { class: 'btn ghost small', type: 'button', text: t('export_csv'), onclick: function () {
        SV.download(SV.csv(['code', 'name', 'email', 'status', 'assigned', 'submitted', 'accepted', 'rejected', 'done'],
          rows.map(function (m) { return [m.code, m.display_name, m.email, m.status, m.assigned, m.submitted, m.accepted, m.rejected, m.done ? 'yes' : 'no']; })), SV.slug(p.name) + '_progress.csv');
      } });
      el.appendChild(h('div', { class: 'row between', style: 'margin-bottom:.6rem' }, filter, exp));
      var holder = h('div');
      function draw() {
        var q = filter.value.trim().toLowerCase();
        var list = rows.filter(function (m) { return !q || [m.code, m.display_name, m.email].join(' ').toLowerCase().indexOf(q) >= 0; });
        SV.clear(holder).appendChild(list.length ? SV.table([t('code'), t('name'), t('email'), t('status'), t('progress'), t('st_accepted_n'), t('st_rejected_n')],
          list.map(function (m) {
            return [h('span', { class: 'ltr', text: m.code || '' }), m.display_name || '', h('span', { class: 'ltr', text: m.email || '' }),
              m.done ? SV.chip('ok', t('done')) : SV.statusChip(m.status),
              h('div', null, h('div', { class: 'small', text: m.submitted + ' / ' + m.assigned }), SV.bar(m.submitted, m.assigned)), String(m.accepted), String(m.rejected)];
          })) : h('p', { class: 'muted', text: t('empty') }));
      }
      filter.addEventListener('input', draw); draw(); el.appendChild(holder);
      SV.clear(body).appendChild(el);
    });
  };

  // ---------- reading speed helpers ----------
  // read the newest settings, change the speeds map, save (never touches other settings)
  function changeSpeeds(p, fn) {
    return ok(sb().from('projects').select('settings').eq('id', p.id).single()).then(function (r) {
      var S = r.settings || {};
      S.speeds = fn(S.speeds || {});
      return ok(sb().from('projects').update({ settings: S }).eq('id', p.id)).then(function () { p.settings = S; });
    });
  }
  function speedSelect(p, pos) {
    var sel = h('select', { 'aria-label': t('speed') }, SV.SPEEDS.map(function (v) { return h('option', { value: v, text: t('speed_' + v), selected: v === SV.speedOf(p, pos) }); }));
    sel.addEventListener('change', function () {
      changeSpeeds(p, function (m) { if (sel.value === 'normal') delete m[String(pos)]; else m[String(pos)] = sel.value; return m; })
        .then(function () { SV.toast(t('saved')); }, function (e) { SV.toast(SV.errText ? SV.errText(e) : String(e.message || e)); });
    });
    return sel;
  }
  function speedBulk(p) {
    var a = h('input', { type: 'number', min: 1, value: 1, style: 'width:6rem' }), b = h('input', { type: 'number', min: 1, value: 1, style: 'width:6rem' });
    var sel = h('select', null, SV.SPEEDS.map(function (v) { return h('option', { value: v, text: t('speed_' + v) }); }));
    var go = h('button', { class: 'btn ghost small', type: 'button', text: t('speed_apply') });
    go.addEventListener('click', SV.run(go, function () {
      var x = +a.value, y = +b.value; if (!(x >= 1) || !(y >= x)) { SV.toast(t('speed_range_bad')); return; }
      return changeSpeeds(p, function (m) {
        for (var i = x; i <= y; i++) { if (sel.value === 'normal') delete m[String(i)]; else m[String(i)] = sel.value; }
        return m;
      }).then(function () { SV.toast(t('saved')); SV.go('#/p/' + p.id + '/sentences'); });
    }));
    return h('div', { class: 'card' }, h('h3', { text: t('speed_bulk') }),
      h('div', { class: 'row' }, SV.field(t('speed_from'), a), SV.field(t('speed_to'), b), SV.field(t('speed'), sel), go));
  }

  // ---------- sentences ----------
  SV.tabs.sentences = function (body, p) {
    return Promise.all([
      ok(sb().from('sentences').select('position,text').eq('project_id', p.id).order('position').limit(100)),
      count(sb().from('sentences').select('id', { count: 'exact', head: true }).eq('project_id', p.id)),
      count(sb().from('recordings').select('id', { count: 'exact', head: true }).eq('project_id', p.id)),
      count(sb().from('project_members').select('id', { count: 'exact', head: true }).eq('project_id', p.id).not('consent_at', 'is', null))
    ]).then(function (r) {
      var first = r[0], total = r[1], recs = r[2], signed = r[3];
      var locked = recs > 0 || signed > 0;
      var ta = h('textarea', { placeholder: t('sent_ph'), style: 'min-height:10rem' });
      var file = h('input', { type: 'file', accept: '.txt,.csv,text/plain' });
      file.addEventListener('change', function () { if (file.files[0]) SV.readText(file.files[0]).then(function (x) { ta.value = x; info(); }); });
      var mode = h('select', null, h('option', { value: 'append', text: t('mode_append') }), locked ? null : h('option', { value: 'replace', text: t('mode_replace') }));
      var infoEl = h('div', { class: 'muted small' });
      function lines() {
        var out = [];
        ta.value.split(/\r?\n/).forEach(function (l) {
          l = l.trim(); var sp = '';
          if (SV.speedOn(p)) {
            var m = l.match(/^(.*?)\s*(?:\t|\|)\s*([^\t|]+)$/);
            if (m && SV.speedWord(m[2])) { sp = SV.speedWord(m[2]); l = m[1].trim(); }
          }
          if (l) out.push({ text: l, speed: sp });
        });
        return out;
      }
      function info() { var L = lines(); infoEl.textContent = t('lines_found', { n: L.length }); }
      ta.addEventListener('input', info);
      var btn = h('button', { class: 'btn', type: 'button', text: t('save_sentences') });
      btn.addEventListener('click', SV.run(btn, function () {
        var L = lines(); if (!L.length) { SV.toast(t('empty')); return; }
        if (L.some(function (x) { return x.text.length > 500; })) { SV.toast(t('too_long_line')); return; }
        var rep = mode.value === 'replace';
        if (!confirm(t(rep ? 'confirm_replace' : 'confirm_append', { n: L.length }))) return;
        var start = Promise.resolve(0);
        if (rep) start = ok(sb().from('sentences').delete().eq('project_id', p.id)).then(function () { return 0; });
        else start = ok(sb().from('sentences').select('position').eq('project_id', p.id).order('position', { ascending: false }).limit(1)).then(function (x) { return x.length ? x[0].position : 0; });
        var baseUsed = 0;
        return start.then(function (base) {
          baseUsed = base;
          var rows = L.map(function (x, i) { return { project_id: p.id, position: base + i + 1, text: x.text }; });
          return inChunks(rows, 500).reduce(function (pr, ch) { return pr.then(function () { return ok(sb().from('sentences').insert(ch)); }); }, Promise.resolve());
        }).then(function () {
          // keep the speeds map in step with the sentence list
          if (!rep && !SV.speedOn(p)) return;
          return changeSpeeds(p, function (m) {
            if (rep) m = {};
            L.forEach(function (x, i) { if (x.speed && x.speed !== 'normal') m[String(baseUsed + i + 1)] = x.speed; });
            return m;
          });
        }).then(function () { SV.toast(t('saved')); SV.go('#/p/' + p.id + '/sentences'); });
      }));
      var el = h('div', null,
        h('p', { class: 'muted', text: t('sentences_intro') }),
        locked ? h('div', { class: 'msg warn', text: t('sent_locked') }) : null,
        h('div', { class: 'card' }, SV.field(t('sentences_one_per_line'), ta), SV.speedOn(p) ? h('div', { class: 'muted small', text: t('speed_paste_hint') }) : null, h('div', { class: 'row', style: 'margin-top:.5rem' }, file), infoEl,
          SV.field(t('mode'), mode), h('div', { style: 'margin-top:1rem' }, btn)),
        h('h2', { text: t('current_sentences', { n: total }) }),
        SV.speedOn(p) ? speedBulk(p) : null,
        first.length ? SV.table(SV.speedOn(p) ? ['#', t('sentence'), t('speed')] : ['#', t('sentence')], first.map(function (s) {
          var row = [String(s.position), h('span', { dir: 'auto', text: s.text })];
          if (SV.speedOn(p)) row.push(speedSelect(p, s.position));
          return row;
        })) : h('p', { class: 'muted', text: t('empty') }),
        total > first.length ? h('p', { class: 'muted small', text: t('showing_first', { n: first.length }) }) : null);
      SV.clear(body).appendChild(el);
    });
  };

  // ---------- people ----------
  SV.tabs.people = function (body, p) {
    return Promise.all([
      ok(sb().from('project_members').select('*').eq('project_id', p.id).order('role').order('code')),
      ok(sb().rpc('member_progress', { p_project: p.id }))
    ]).then(function (r) {
      var members = r[0], prog = {}; r[1].forEach(function (x) { prog[x.member_id] = x; });
      var ta = h('textarea', { placeholder: t('emails_ph'), dir: 'ltr' });
      var role = h('select', null, h('option', { value: 'participant', text: t('role_participant') }), h('option', { value: 'client', text: t('role_client') }));
      var btn = h('button', { class: 'btn', type: 'button', text: t('add') });
      btn.addEventListener('click', SV.run(btn, function () {
        var pe = SV.parseEmails(ta.value);
        if (pe.bad.length) { SV.toast(t('bad_emails', { list: pe.bad.slice(0, 3).join(', ') })); return; }
        if (!pe.emails.length) { SV.toast(t('empty')); return; }
        var rows = pe.emails.map(function (e) { return { project_id: p.id, email: e, role: role.value }; });
        return inChunks(rows, 200).reduce(function (pr, ch) {
          return pr.then(function (n) {
            return ok(sb().from('project_members').upsert(ch, { onConflict: 'project_id,email', ignoreDuplicates: true }).select('id')).then(function (d) { return n + d.length; });
          });
        }, Promise.resolve(0)).then(function (n) {
          SV.toast(t('added_n', { n: n, skipped: rows.length - n })); SV.go('#/p/' + p.id + '/people');
        });
      }));
      var msgText = t('invite_text', { url: (window.SV_CONFIG && window.SV_CONFIG.signInUrl) || location.origin });
      var copy = h('button', { class: 'btn ghost small', type: 'button', text: t('copy_invite'), onclick: function () {
        if (navigator.clipboard) navigator.clipboard.writeText(msgText).then(function () { SV.toast(t('copied')); }); else SV.toast(msgText);
      } });
      var rows = members.map(function (m) {
        var pr = prog[m.id];
        var del = h('button', { class: 'btn ghost small', type: 'button', text: t('remove') });
        del.addEventListener('click', SV.run(del, function () {
          if (!confirm(t('confirm_remove', { email: m.email }))) return;
          return ok(sb().from('project_members').delete().eq('id', m.id)).then(function () { SV.go(location.hash); });
        }));
        return [h('span', { class: 'ltr', text: m.code || '' }), h('span', { class: 'ltr', text: m.email }), SV.chip('', t('role_' + m.role)),
          m.consent_at ? SV.chip('ok', t('signed')) : SV.chip('', t('st_' + m.status)),
          m.role === 'participant' && pr ? pr.submitted + ' / ' + pr.assigned : '',
          SV.isOwner() ? h('span', { class: 'row' }, h('a', { class: 'btn ghost small', href: '#/p/' + p.id + '/as/' + m.id, text: t('va_btn') }), m.consent_at ? '' : del) : ''];
      });
      var el = h('div', null,
        SV.isOwner() ? h('div', { class: 'card' }, h('h3', { text: t('add_people') }), h('p', { class: 'muted small', text: t('add_people_hint') }),
          ta, SV.field(t('role'), role), h('div', { class: 'row', style: 'margin-top:1rem' }, btn, copy)) : null,
        h('h2', { text: t('people_n', { n: members.length }) }),
        members.length ? SV.table([t('code'), t('email'), t('role'), t('status'), t('progress'), ''], rows) : h('p', { class: 'muted', text: t('empty') }));
      SV.clear(body).appendChild(el);
    });
  };

  // ---------- review ----------
  var REASONS = ['r_noise', 'r_wrong_text', 'r_clipped', 'r_quiet', 'r_cut', 'r_other'];
  SV.reasonSelect = function () {
    var sel = h('select', null, REASONS.map(function (k) { return h('option', { value: k, text: t(k) }); }));
    var other = h('input', { type: 'text', placeholder: t('r_note'), maxlength: 200, style: 'margin-top:.3rem' });
    var box = h('div', null, sel, other);
    box.value = function () { return t(sel.value) + (other.value.trim() ? ': ' + other.value.trim() : ''); };
    return box;
  };
  SV.signedUrl = function (path) {
    return sb().storage.from('recordings').createSignedUrl(path, 3600).then(function (r) { if (r.error) throw r.error; return r.data.signedUrl; });
  };
  SV.issueChips = function (a) {
    var out = [];
    ((a && a.issues) || []).forEach(function (i) { out.push(SV.chip('warn', t('iss_' + i))); out.push(' '); });
    return out;
  };

  SV.tabs.review = function (body, p) {
    var status = h('select', null, ['submitted', 'accepted', 'rejected'].map(function (s) { return h('option', { value: s, text: t('st_' + s) }); }));
    var code = h('input', { type: 'search', placeholder: t('filter_code'), style: 'max-width:12rem' });
    var list = h('div'), more = h('button', { class: 'btn ghost', type: 'button', text: t('load_more'), hidden: true });
    var PAGE = 20, offset = 0, memCache = {}, sentCache = {};

    function loadRefs(recs) {
      var needM = [], needS = [];
      recs.forEach(function (r) { if (!memCache[r.member_id] && needM.indexOf(r.member_id) < 0) needM.push(r.member_id); if (!sentCache[r.sentence_id] && needS.indexOf(r.sentence_id) < 0) needS.push(r.sentence_id); });
      return Promise.all([
        needM.length ? ok(sb().from('project_members').select('id,code,profile').in('id', needM)) : [],
        needS.length ? ok(sb().from('sentences').select('id,position,text').in('id', needS)) : []
      ]).then(function (x) { x[0].forEach(function (m) { memCache[m.id] = m; }); x[1].forEach(function (s) { sentCache[s.id] = s; }); });
    }
    function card(r) {
      var m = memCache[r.member_id] || {}, s = sentCache[r.sentence_id] || {};
      var audioBox = h('div', { style: 'flex:1;min-width:14rem' });
      var play = h('button', { class: 'btn ghost small', type: 'button', text: t('play') });
      play.addEventListener('click', SV.run(play, function () {
        return SV.signedUrl(r.storage_path).then(function (u) {
          SV.clear(audioBox).appendChild(h('audio', { controls: true, autoplay: true, src: u }));
        });
      }));
      var reason = SV.reasonSelect(); reason.hidden = true;
      var acc = h('button', { class: 'btn ok small', type: 'button', text: t('accept') });
      var rej = h('button', { class: 'btn bad small', type: 'button', text: t('reject') });
      var conf = h('button', { class: 'btn bad small', type: 'button', text: t('confirm_reject'), hidden: true });
      var el = h('div', { class: 'card' });
      function decide(dec, why) {
        return ok(sb().rpc('review_recording', { p_rec: r.id, p_decision: dec, p_reason: why || null, p_stage: 'staff' })).then(function () {
          r.status = dec === 'accept' ? 'accepted' : 'rejected';
          if (status.value === 'submitted') { el.remove(); offset = Math.max(0, offset - 1); if (!list.querySelector('.card')) return load(true); } else SV.toast(t('saved'));
        });
      }
      acc.addEventListener('click', SV.run(acc, function () { return decide('accept'); }));
      rej.addEventListener('click', function () { reason.hidden = false; conf.hidden = false; rej.hidden = true; });
      conf.addEventListener('click', SV.run(conf, function () { return decide('reject', reason.value()); }));
      el.appendChild(h('div', { class: 'row between' },
        h('div', null, h('b', { class: 'ltr', text: m.code || '' }), ' ', h('span', { class: 'muted small', text: '#' + (s.position || '') + ' · ' + SV.fmtSec(r.duration_ms) + ' · take ' + r.take })),
        h('div', null, SV.statusChip(r.status))));
      var spc = SV.speedChip(p, s.position, false);
      if (spc) el.appendChild(h('div', null, spc));
      el.appendChild(h('div', { dir: 'auto', style: 'margin:.5rem 0;font-size:1.1rem', text: s.text || '' }));
      el.appendChild(h('div', null, SV.issueChips(r.auto_check)));
      if (r.reason) el.appendChild(h('div', { class: 'muted small', text: t('reason') + ': ' + r.reason }));
      el.appendChild(h('div', { class: 'row', style: 'margin-top:.5rem' }, play, audioBox));
      el.appendChild(h('div', { class: 'row', style: 'margin-top:.6rem' }, acc, rej, conf));
      el.appendChild(reason);
      return el;
    }
    function load(reset) {
      if (reset) { offset = 0; SV.clear(list); }
      var q = sb().from('recordings').select('*').eq('project_id', p.id).eq('superseded', false).eq('status', status.value)
        .order('created_at', { ascending: status.value === 'submitted' }).range(offset, offset + PAGE - 1);
      var codeQ = code.value.trim().toUpperCase();
      var pre = Promise.resolve(null);
      if (codeQ) pre = ok(sb().from('project_members').select('id').eq('project_id', p.id).ilike('code', codeQ + '%')).then(function (ms) { return ms.map(function (m) { return m.id; }); });
      return pre.then(function (ids) {
        if (ids) { if (!ids.length) return []; q = q.in('member_id', ids); }
        return ok(q);
      }).then(function (recs) {
        return loadRefs(recs).then(function () {
          recs.forEach(function (r) { list.appendChild(card(r)); });
          offset += recs.length; more.hidden = recs.length < PAGE;
          if (reset && !recs.length) list.appendChild(h('p', { class: 'muted', text: t('nothing_to_review') }));
        });
      });
    }
    status.addEventListener('change', function () { load(true); });
    var tm; code.addEventListener('input', function () { clearTimeout(tm); tm = setTimeout(function () { load(true); }, 350); });
    more.addEventListener('click', SV.run(more, function () { return load(false); }));
    SV.clear(body).appendChild(h('div', null, h('div', { class: 'row', style: 'margin-bottom:.8rem' }, status, code), list, h('div', { class: 'center' }, more)));
    return load(true);
  };

  // ---------- join link (owner) ----------
  function joinCard(p) {
    var box = h('div', { class: 'card' });
    function draw(L) {
      var on = h('input', { type: 'checkbox', checked: !!L.enabled });
      var max = h('input', { type: 'number', min: 1, value: L.max_members || '', style: 'max-width:10rem' });
      var save = h('button', { class: 'btn', type: 'button', text: t('join_save') });
      function put(rotate) {
        return ok(sb().rpc('join_link_set', { p_project: p.id, p_enabled: on.checked, p_max: max.value ? +max.value : null, p_rotate: !!rotate })).then(function (r) { draw(r); SV.toast(t('saved')); });
      }
      save.addEventListener('click', SV.run(save, function () { return put(false); }));
      SV.clear(box).appendChild(h('div', null,
        h('h3', { text: t('join_title') }), h('p', { class: 'muted small', text: t('join_hint') }),
        h('label', { class: 'chk' }, on, t('join_on')), SV.field(t('join_max'), max, t('join_max_hint')),
        h('div', { class: 'muted small', text: t('join_joined', { n: L.joined || 0 }) }), h('div', { style: 'margin-top:.8rem' }, save)));
      if (L.token && L.enabled) {
        var url = (window.SV_CONFIG.signInUrl || location.origin).replace(/\/$/, '') + '/#/join/' + L.token;
        var inp = h('input', { type: 'text', readonly: true, dir: 'ltr', value: url, id: 'joinurl' });
        var copy = h('button', { class: 'btn ghost small', type: 'button', text: t('join_copy') });
        copy.addEventListener('click', function () {
          function done() { SV.toast(t('join_copied')); }
          inp.focus(); inp.select();
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(done, function () { try { document.execCommand('copy'); } catch (e) { /* ignore */ } done(); });
          else { try { document.execCommand('copy'); } catch (e) { /* ignore */ } done(); }
        });
        var fresh = h('button', { class: 'btn ghost small', type: 'button', text: t('join_new') });
        fresh.addEventListener('click', SV.run(fresh, function () { if (!confirm(t('join_new_confirm'))) return; return put(true); }));
        box.appendChild(h('div', { style: 'margin-top:1rem' }, SV.field(t('join_link'), inp), h('div', { class: 'row' }, copy, fresh)));
      } else { box.appendChild(h('p', { class: 'muted small', style: 'margin-top:.8rem', text: t('join_off_note') })); }
    }
    box.appendChild(h('p', { class: 'muted', text: '…' }));
    ok(sb().rpc('join_link_get', { p_project: p.id })).then(draw).catch(function (e) { SV.clear(box).appendChild(SV.msg('bad', SV.errText(e))); });
    return box;
  }

  // ---------- settings ----------
  SV.tabs.settings = function (body, p) {
    var S = JSON.parse(JSON.stringify(p.settings || {}));
    S.audio = S.audio || {}; S.profile_fields = S.profile_fields || [];
    var f = {
      name: h('input', { type: 'text', value: p.name, maxlength: 120 }), language: h('input', { type: 'text', value: p.language || '' }),
      dialect: h('input', { type: 'text', value: p.dialect || '' }), target: h('input', { type: 'number', min: 1, value: p.target_participants || '' }),
      per: h('input', { type: 'number', min: 1, value: p.sentences_per_participant || '' }), dl: h('input', { type: 'date', value: p.deadline || '' }),
      status: h('select', null, ['draft', 'active', 'closed'].map(function (s) { return h('option', { value: s, text: t('st_' + s), selected: s === p.status }); })),
      rate: h('select', null, [16000, 22050, 24000, 44100, 48000].map(function (r) { return h('option', { value: r, text: r + ' Hz', selected: r === (S.audio.sample_rate || 16000) }); })),
      bits: h('select', null, [16, 24, 32].map(function (b) { return h('option', { value: b, text: b === 32 ? '32-bit float' : b + '-bit', selected: b === (S.audio.bit_depth || 16) }); })),
      min: h('input', { type: 'number', step: '0.1', min: 0, value: S.audio.min_seconds != null ? S.audio.min_seconds : 0.5 }),
      max: h('input', { type: 'number', step: '0.5', min: 1, value: S.audio.max_seconds != null ? S.audio.max_seconds : 10 }),
      proc: h('input', { type: 'checkbox', checked: !!S.audio.processing }),
      mode: h('select', null, ['all', 'random', 'first'].map(function (s) { return h('option', { value: s, text: t('am_' + s), selected: s === (S.assignment_mode || 'all') }); })),
      review: h('input', { type: 'checkbox', checked: !!S.client_review_enabled }),
      speed: h('input', { type: 'checkbox', checked: !!S.sentence_speed }),
      fstart: h('input', { type: 'number', min: 0, step: 1, value: S.file_start || 1, dir: 'ltr' }),
      pool: h('input', { type: 'text', maxlength: 60, value: S.pool_group || '', placeholder: 'Arabic' }),
      naming: h('input', { type: 'text', value: S.naming || '{code}_{position}', dir: 'ltr' }),
      cver: h('input', { type: 'text', value: S.consent_version || '1', dir: 'ltr' }),
      ctext: h('textarea', { style: 'min-height:9rem' })
    };
    f.ctext.value = S.consent_text || '';
    var fieldsBox = h('div');
    function drawFields() {
      SV.clear(fieldsBox);
      S.profile_fields.forEach(function (fl, i) {
        var key = h('input', { type: 'text', value: fl.key, dir: 'ltr', placeholder: 'key' }), lab = h('input', { type: 'text', value: fl.label, placeholder: t('label') });
        var req = h('input', { type: 'checkbox', checked: !!fl.required }), vis = h('input', { type: 'checkbox', checked: !!fl.client_visible });
        key.addEventListener('input', function () { fl.key = key.value.trim(); }); lab.addEventListener('input', function () { fl.label = lab.value; });
        req.addEventListener('change', function () { fl.required = req.checked; }); vis.addEventListener('change', function () { fl.client_visible = vis.checked; });
        fieldsBox.appendChild(h('div', { class: 'field-row' }, key, lab,
          h('label', { class: 'chk' }, req, t('required')), h('label', { class: 'chk' }, vis, t('client_sees')),
          h('button', { class: 'btn ghost small', type: 'button', text: '×', 'aria-label': t('remove'), onclick: function () { S.profile_fields.splice(i, 1); drawFields(); } })));
      });
    }
    drawFields();
    var addF = h('button', { class: 'btn ghost small', type: 'button', text: t('add_field'), onclick: function () { S.profile_fields.push({ key: '', label: '', required: false, client_visible: false }); drawFields(); } });
    var btn = h('button', { class: 'btn', type: 'button', text: t('save') });
    btn.addEventListener('click', SV.run(btn, function () {
      if (!f.name.value.trim()) { SV.toast(t('name_required')); return; }
      var keys = {}, bad = null;
      S.profile_fields.forEach(function (x) { if (!/^[a-z][a-z0-9_]*$/.test(x.key || '')) bad = bad || t('bad_key'); if (keys[x.key]) bad = bad || t('dup_key'); keys[x.key] = 1; if (!x.label) bad = bad || t('label_required'); });
      if (!keys.name) bad = bad || t('need_name_field');
      if (bad) { SV.toast(bad); return; }
      if (!/\{(code|num)\}/.test(f.naming.value)) { SV.toast(t('naming_needs_code')); return; }
      var okTok = SV.NAME_TOKENS.concat(S.profile_fields.map(function (x) { return x.key; })), badTok = null;
      (f.naming.value.match(/\{(\w+)\}/g) || []).forEach(function (m) { if (okTok.indexOf(m.slice(1, -1)) < 0) badTok = badTok || m; });
      if (badTok) { SV.toast(t('naming_bad_token', { x: badTok })); return; }
      if (f.fstart.value !== '' && !(+f.fstart.value >= 0)) { SV.toast(t('file_start_bad')); return; }
      S.file_start = f.fstart.value === '' ? 1 : Math.floor(+f.fstart.value);
      S.audio = { format: 'wav', sample_rate: +f.rate.value, bit_depth: +f.bits.value, channels: 1, min_seconds: +f.min.value, max_seconds: +f.max.value, processing: f.proc.checked };
      S.pool_group = f.pool.value.trim(); S.assignment_mode = f.mode.value; S.client_review_enabled = f.review.checked; S.sentence_speed = f.speed.checked; S.naming = f.naming.value.trim();
      S.consent_version = f.cver.value.trim() || '1'; S.consent_text = f.ctext.value.trim();
      var upd = { name: f.name.value.trim(), language: f.language.value.trim() || null, dialect: f.dialect.value.trim() || null,
        target_participants: f.target.value ? +f.target.value : null, sentences_per_participant: f.per.value ? +f.per.value : null,
        deadline: f.dl.value || null, status: f.status.value, settings: S };
      return ok(sb().from('projects').update(upd).eq('id', p.id)).then(function () { SV.toast(t('saved')); });
    }));
    var el = h('div', { style: 'max-width:46rem' },
      joinCard(p),
      h('div', { class: 'card' }, h('h3', { text: t('set_general') }), SV.field(t('project_name'), f.name), SV.field(t('language'), f.language), SV.field(t('dialect'), f.dialect),
        SV.field(t('target_participants'), f.target), SV.field(t('sentences_per_participant'), f.per, t('per_hint')), SV.field(t('deadline'), f.dl), SV.field(t('status'), f.status)),
      h('div', { class: 'card' }, h('h3', { text: t('set_audio') }), SV.field(t('sample_rate'), f.rate), SV.field(t('bit_depth'), f.bits, t('bit_depth_hint')), SV.field(t('min_seconds'), f.min), SV.field(t('max_seconds'), f.max),
        h('label', { class: 'chk', style: 'margin-top:.8rem' }, f.proc, t('audio_processing')), h('div', { class: 'muted small', text: t('audio_processing_hint') })),
      h('div', { class: 'card' }, h('h3', { text: t('set_assign') }), SV.field(t('assignment_mode'), f.mode, t('assignment_hint')),
        SV.field(t('pool_setting'), f.pool, t('pool_setting_hint')),
        SV.field(t('naming_rule'), f.naming, t('naming_hint')), SV.field(t('file_start'), f.fstart, t('file_start_hint')),
        h('label', { class: 'chk', style: 'margin-top:.8rem' }, f.review, t('client_review')),
        h('label', { class: 'chk', style: 'margin-top:.8rem' }, f.speed, t('sentence_speed')), h('div', { class: 'muted small', text: t('sentence_speed_hint') })),
      h('div', { class: 'card' }, h('h3', { text: t('set_fields') }), h('p', { class: 'muted small', text: t('fields_hint') }), fieldsBox, addF),
      h('div', { class: 'card' }, h('h3', { text: t('set_consent') }), SV.field(t('consent_version'), f.cver), SV.field(t('consent_text'), f.ctext)),
      btn);
    SV.clear(body).appendChild(el);
    return Promise.resolve();
  };

  // ---------- participant pool (owner) ----------
  SV.views.pool = function (ctx) {
    return Promise.all([ok(sb().rpc('pool_groups')), ok(sb().from('projects').select('id,name').order('created_at', { ascending: false }))]).then(function (r) {
      var groups = r[0] || [], projects = r[1] || [];
      var gsel = h('select', { id: 'poolgroup' }, groups.map(function (g) { return h('option', { value: g.grp, text: SV.groupLabel(g.grp) + ' (' + g.n + ')' }); }));
      var holder = h('div'), q = h('input', { type: 'search', placeholder: t('pool_search_ph'), id: 'poolq' });
      var psel = h('select', { id: 'poolproj' }, projects.map(function (x) { return h('option', { value: x.id, text: x.name }); }));
      var addBtn = h('button', { class: 'btn', type: 'button', text: t('pool_add') });
      var rows = [], chosen = {}, selects = {}, filtered = [];

      function shown() {
        var needle = q.value.trim().toLowerCase();
        return rows.filter(function (x) {
          if (needle && (x.email + ' ' + JSON.stringify(x.data)).toLowerCase().indexOf(needle) < 0) return false;
          return Object.keys(selects).every(function (k) { var v = selects[k].value; return !v || String(x.data[k]) === v; });
        });
      }
      function draw() {
        filtered = shown();
        var keys = [], seen = {};
        rows.forEach(function (x) { Object.keys(x.data || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } }); });
        keys = keys.slice(0, 8);
        var all = h('input', { type: 'checkbox', 'aria-label': t('pool_select_all') });
        all.checked = filtered.length > 0 && filtered.every(function (x) { return chosen[x.email]; });
        all.addEventListener('change', function () { filtered.forEach(function (x) { if (all.checked) chosen[x.email] = 1; else delete chosen[x.email]; }); draw(); });
        var table = SV.table(['', t('email')].concat(keys), filtered.slice(0, 300).map(function (x) {
          var cb = h('input', { type: 'checkbox', 'aria-label': x.email }); cb.checked = !!chosen[x.email];
          cb.addEventListener('change', function () { if (cb.checked) chosen[x.email] = 1; else delete chosen[x.email]; count.textContent = t('pool_chosen', { n: Object.keys(chosen).length }); });
          return [cb, h('span', { class: 'ltr', text: x.email })].concat(keys.map(function (k) { return x.data[k] == null ? '' : String(x.data[k]); }));
        }));
        SV.clear(holder).appendChild(h('div', null, h('p', { class: 'muted small', text: t('pool_shown', { a: filtered.length, b: rows.length }) + (filtered.length > 300 ? ' ' + t('pool_first300') : '') }), h('label', { class: 'chk', style: 'margin:.4rem 0' }, all, t('pool_select_all')), table));
        count.textContent = t('pool_chosen', { n: Object.keys(chosen).length });
      }
      var count = h('span', { class: 'muted small', id: 'poolcount' });
      var filterBox = h('div', { class: 'row' });
      function load() {
        chosen = {}; selects = {}; SV.clear(filterBox);
        if (!gsel.value) { SV.clear(holder).appendChild(h('p', { class: 'muted', text: t('pool_empty') })); return Promise.resolve(); }
        return ok(sb().rpc('pool_search', { p_group: gsel.value, p_limit: 2000, p_offset: 0 })).then(function (res) {
          rows = (res && res.rows) || [];
          var vals = {};
          rows.forEach(function (x) { Object.keys(x.data || {}).forEach(function (k) { if (k === 'name') return; (vals[k] = vals[k] || {})[String(x.data[k])] = 1; }); });
          Object.keys(vals).forEach(function (k) {
            var list = Object.keys(vals[k]).sort(); if (list.length < 2 || list.length > 30) return;
            var sel = h('select', { 'aria-label': k }, [h('option', { value: '', text: k + ': ' + t('pool_any') })].concat(list.map(function (v) { return h('option', { value: v, text: v }); })));
            sel.addEventListener('change', draw); selects[k] = sel; filterBox.appendChild(sel);
          });
          draw();
          if (res && res.total > rows.length) holder.appendChild(h('p', { class: 'muted small', text: t('pool_more', { n: res.total }) }));
        });
      }
      gsel.addEventListener('change', load); q.addEventListener('input', draw);
      addBtn.addEventListener('click', SV.run(addBtn, function () {
        var emails = Object.keys(chosen); if (!emails.length) { SV.toast(t('pool_none_chosen')); return; }
        if (!psel.value) { SV.toast(t('empty')); return; }
        var batch = emails.map(function (e) { return { project_id: psel.value, email: e, role: 'participant' }; });
        return inChunks(batch, 200).reduce(function (pr, ch) {
          return pr.then(function (n) { return ok(sb().from('project_members').upsert(ch, { onConflict: 'project_id,email', ignoreDuplicates: true }).select('id')).then(function (d) { return n + d.length; }); });
        }, Promise.resolve(0)).then(function (n) { SV.toast(t('added_n', { n: n, skipped: batch.length - n })); chosen = {}; draw(); });
      }));
      function csvOf(list, label) {
        var keys = [], seen = {};
        list.forEach(function (x) { Object.keys(x.data || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } }); });
        return list.map(function (x) { return [label(x), x.email].concat(keys.map(function (k) { return x.data[k]; })).map(SV.csvCell).join(','); });
      }
      var exp1 = h('button', { class: 'btn ghost', type: 'button', id: 'pool_export', text: t('pool_export') });
      exp1.addEventListener('click', function () {
        var keys = [], seen = {}; filtered.forEach(function (x) { Object.keys(x.data || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } }); });
        SV.downloadCsv('speakers-' + String(gsel.value).replace(/[^\w-]+/g, '_') + '.csv', [['Language', 'Email'].concat(keys).map(SV.csvCell).join(',')].concat(csvOf(filtered, function () { return gsel.value; })));
      });
      var expAll = h('button', { class: 'btn ghost', type: 'button', id: 'pool_export_all', text: t('pool_export_all') });
      expAll.addEventListener('click', SV.run(expAll, function () {
        return Promise.all(groups.map(function (g) { return ok(sb().rpc('pool_search', { p_group: g.grp, p_limit: 2000, p_offset: 0 })).then(function (res) { return ((res && res.rows) || []).map(function (x) { x.__g = g.grp; return x; }); }); })).then(function (parts) {
          var all = [].concat.apply([], parts), keys = [], seen = {};
          all.forEach(function (x) { Object.keys(x.data || {}).forEach(function (k) { if (!seen[k]) { seen[k] = 1; keys.push(k); } }); });
          SV.downloadCsv('speakers-all.csv', [['Language', 'Email'].concat(keys).map(SV.csvCell).join(',')].concat(csvOf(all, function (x) { return x.__g; })));
        });
      }));
      var total = groups.reduce(function (n, g) { return n + g.n; }, 0);
      var byLang = {}, order = [];
      groups.forEach(function (g) { var mm = String(g.grp).match(/^(.+) \((.+)\)$/), lk = mm ? mm[1] : g.grp; if (!byLang[lk]) { byLang[lk] = { n: 0, rows: [] }; order.push(lk); } byLang[lk].n += g.n; byLang[lk].rows.push(g); });
      var known = SV.LANGS.map(function (x) { return x.k; });
      order.sort(function (x, y) { var a1 = known.indexOf(x), b1 = known.indexOf(y); return (a1 < 0 ? 99 : a1) - (b1 < 0 ? 99 : b1) || (x < y ? -1 : 1); });
      var sumRows = [];
      order.forEach(function (lk) {
        sumRows.push([h('b', { text: SV.langLabel(lk) }), h('b', { text: String(byLang[lk].n) })]);
        byLang[lk].rows.forEach(function (g) { sumRows.push([h('span', { style: 'padding-inline-start:1rem', text: SV.groupLabel(g.grp) }), String(g.n)]); });
      });
      var sumTable = groups.length ? SV.table([t('su_lang_col'), t('su_people_col')], sumRows) : null;
      var el = h('div', null, h('h1', { text: t('pool_title') }), h('p', { class: 'muted', text: t('pool_intro') }),
        groups.length ? h('div', { class: 'card' }, h('h3', { text: t('su_langs_title') }), sumTable, h('p', { class: 'muted small', text: t('su_langs_total') + ': ' + total }), h('div', { class: 'row' }, expAll)) : null,
        groups.length ? h('div', null,
          h('div', { class: 'card' }, SV.field(t('pool_group'), gsel), SV.field(t('pool_search'), q), filterBox, h('div', { class: 'row', style: 'margin-top:.6rem' }, exp1)),
          holder,
          h('div', { class: 'card', style: 'margin-top:1rem' }, h('h3', { text: t('pool_add_title') }), SV.field(t('pool_project'), psel), h('div', { class: 'row', style: 'margin-top:.8rem' }, addBtn, count)))
        : h('div', { class: 'card' }, h('p', { text: t('pool_empty') })));
      ctx.set(el);
      return groups.length ? load() : null;
    });
  };

  // ---------- team ----------
  SV.views.team = function (ctx) {
    return Promise.all([
      ok(sb().from('profiles').select('id,email,staff_role,created_at').not('staff_role', 'is', null)),
      ok(sb().from('staff_invites').select('*'))
    ]).then(function (r) {
      var staff = r[0], inv = r[1], active = {}; staff.forEach(function (x) { active[x.email] = 1; });
      var email = h('input', { type: 'email', dir: 'ltr', placeholder: 'name@example.com' });
      var btn = h('button', { class: 'btn', type: 'button', text: t('add') });
      btn.addEventListener('click', SV.run(btn, function () {
        var e = email.value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { SV.toast(t('bad_email')); return; }
        return ok(sb().from('staff_invites').upsert({ email: e, org_id: SV.profile.org_id, staff_role: 'reviewer' }, { onConflict: 'email', ignoreDuplicates: true }))
          .then(function () { SV.go(location.hash); });
      }));
      var rows = staff.map(function (s) { return [h('span', { class: 'ltr', text: s.email }), SV.chip('', t('role_' + s.staff_role)), SV.chip('ok', t('st_active')), '']; });
      inv.forEach(function (i) {
        if (active[i.email]) return;
        var del = h('button', { class: 'btn ghost small', type: 'button', text: t('remove') });
        del.addEventListener('click', SV.run(del, function () { return ok(sb().from('staff_invites').delete().eq('email', i.email)).then(function () { SV.go(location.hash); }); }));
        rows.push([h('span', { class: 'ltr', text: i.email }), SV.chip('', t('role_' + i.staff_role)), SV.chip('warn', t('st_invited')), i.staff_role === 'owner' ? '' : del]);
      });
      var bkb = h('button', { class: 'btn ghost', type: 'button', id: 'bk_btn', text: t('bk_btn') });
      bkb.addEventListener('click', SV.run(bkb, function () {
        var tables = ['organizations', 'projects', 'project_members', 'profiles', 'assignments', 'deliveries', 'delivery_items', 'reviews', 'recordings'];
        var custom = {
          pool_profiles: function () {
            return ok(sb().rpc('pool_groups')).then(function (gs) {
              return (gs || []).reduce(function (pr, g) {
                return pr.then(function (acc) {
                  function more(off) {
                    return ok(sb().rpc('pool_search', { p_group: g.grp, p_limit: 2000, p_offset: off })).then(function (res) {
                      var rows = (res && res.rows) || [];
                      rows.forEach(function (x) { var o = { grp: g.grp, email: x.email }; Object.keys(x.data || {}).forEach(function (k) { o[k] = x.data[k]; }); acc.push(o); });
                      return rows.length === 2000 ? more(off + 2000) : acc;
                    });
                  }
                  return more(0);
                });
              }, Promise.resolve([]));
            });
          },
          vendor_capacity: function () { return ok(sb().rpc('vendor_capacity_all')).then(function (r) { return r || []; }); },
          project_needs: function () { return staffAll().then(function (x) { return x.needs; }); },
          vendor_requests: function () { return staffAll().then(function (x) { return x.requests; }); }
        };
        var staffCache = null;
        function staffAll() {
          if (staffCache) return staffCache;
          staffCache = ok(sb().from('projects').select('id,name')).then(function (ps) {
            var out = { needs: [], requests: [] };
            return (ps || []).reduce(function (pr, p) {
              return pr.then(function () {
                return ok(sb().rpc('staffing_get', { p_project: String(p.id) })).then(function (d) {
                  ((d && d.needs) || []).forEach(function (n) { out.needs.push({ project_id: p.id, project: p.name, grp: n.grp, needed: n.needed }); });
                  ((d && d.requests) || []).forEach(function (q) { out.requests.push({ project_id: p.id, project: p.name, grp: q.grp, vendor: q.name, phone: q.phone, email: q.email, requested: q.requested, status: q.status, note: q.note }); });
                });
              });
            }, Promise.resolve()).then(function () { return out; });
          });
          return staffCache;
        }
        tables = tables.concat(Object.keys(custom));
        SV.toast(t('bk_busy'));
        function grab(tb) {
          var rows = [];
          function page(from) {
            return sb().from(tb).select('*').range(from, from + 999).then(function (r) {
              if (r.error) throw r.error;
              rows = rows.concat(r.data || []);
              return (r.data && r.data.length === 1000) ? page(from + 1000) : rows;
            });
          }
          return custom[tb] ? custom[tb]() : page(0);
        }
        function toCsv(rows) {
          var cols = []; rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (cols.indexOf(k) < 0) cols.push(k); }); });
          var out = [cols.map(SV.csvCell).join(',')];
          rows.forEach(function (r) { out.push(cols.map(function (k) { var v = r[k]; return SV.csvCell(v !== null && typeof v === 'object' ? JSON.stringify(v) : v); }).join(',')); });
          return '\ufeff' + out.join('\r\n');
        }
        var files = [], notes = ['Sayvoi platform backup', new Date().toISOString(), ''];
        return tables.reduce(function (pr, tb) {
          return pr.then(function () {
            return grab(tb).then(function (rows) { files.push({ name: tb + '.csv', data: toCsv(rows) }); notes.push(tb + ': ' + rows.length + ' rows'); })
              .catch(function (e) { notes.push(tb + ': NOT EXPORTED (' + (e && e.message || 'error') + ')'); });
          });
        }, Promise.resolve()).then(function () {
          files.push({ name: 'README.txt', data: notes.join('\n') });
          return SV.zip(files);
        }).then(function (blob) {
          var a = h('a', { href: URL.createObjectURL(blob), download: 'sayvoi-backup-' + new Date().toISOString().slice(0, 10) + '.zip' });
          document.body.appendChild(a); a.click(); document.body.removeChild(a); SV.toast(t('bk_done'));
        });
      }));
      var du = h('input', { type: 'email', dir: 'ltr', id: 'du_email', placeholder: 'name@example.com' });
      var dub = h('button', { class: 'btn ghost', type: 'button', id: 'du_btn', text: t('du_btn') });
      dub.addEventListener('click', SV.run(dub, function () {
        var e = du.value.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { SV.toast(t('bad_email')); return; }
        if (!confirm(t('du_confirm', { email: e }))) return;
        return ok(sb().rpc('owner_delete_user', { p_email: e })).then(function (r) {
          SV.toast(t(r === 'deleted' ? 'du_deleted' : 'du_' + r)); if (r === 'deleted') du.value = '';
        });
      }));
      ctx.set(h('div', null, h('h1', { text: t('nav_team') }),
        h('div', { class: 'card', style: 'max-width:34rem' }, h('h3', { text: t('add_reviewer') }), h('p', { class: 'muted small', text: t('add_reviewer_hint') }), email, h('div', { style: 'margin-top:.8rem' }, btn)),
        h('div', { class: 'card', style: 'max-width:34rem;margin-top:1rem' }, h('h3', { text: t('du_title') }), h('p', { class: 'muted small', text: t('du_hint') }), du, h('div', { style: 'margin-top:.8rem' }, dub)),
        h('div', { class: 'card', style: 'max-width:34rem;margin-top:1rem' }, h('h3', { text: t('bk_title') }), h('p', { class: 'muted small', text: t('bk_hint') }), bkb),
        SV.table([t('email'), t('role'), t('status'), ''], rows)));
    });
  };
})();

(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var RANK = { now: 0, '1-2': 1, '3-7': 2, '7+': 3 };
  SV.views.capacityAll = function (ctx) {
    return SV.ok(SV.sb.rpc('vendor_capacity_all')).then(function (rows) {
      rows = rows || [];
      var maxSel = h('select', { id: 'cap_f_lead' }, [h('option', { value: '9', text: t('cap_filter_any') })].concat(SV.LEADS.map(function (x) { return h('option', { value: String(RANK[x]), text: SV.leadLabel(x) }); })));
      var langs = []; rows.forEach(function (r) { var mm = String(r.grp).match(/^(.+) \((.+)\)$/), lk = mm ? mm[1] : r.grp; if (langs.indexOf(lk) < 0) langs.push(lk); });
      var known = SV.LANGS.map(function (x) { return x.k; });
      langs.sort(function (a, b) { var x = known.indexOf(a), y = known.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || (a < b ? -1 : 1); });
      var langSel = h('select', { id: 'cap_f_lang' }, [h('option', { value: '', text: t('cap_all') })].concat(langs.map(function (k) { return h('option', { value: k, text: SV.langLabel(k) }); })));
      var out = h('div');
      var search = h('input', { type: 'search', id: 'cap_q', placeholder: t('cap_search_ph') });
      var viewSel = h('select', { id: 'cap_view' }, [h('option', { value: 'vendor', text: t('cap_by_vendor') }), h('option', { value: 'lang', text: t('cap_by_lang') })]);
      try { if (localStorage.getItem('sv_cap_view') === 'lang') viewSel.value = 'lang'; } catch (e) {}
      viewSel.addEventListener('change', function () { try { localStorage.setItem('sv_cap_view', viewSel.value); } catch (e) {} });
      var expBtn = h('button', { class: 'btn ghost', type: 'button', id: 'cap_export', text: t('cap_export') });
      function keyOf(r) { return r.email || r.name; }
      function filtered() {
        var mx = parseInt(maxSel.value, 10), lf = langSel.value, term = search.value.trim().toLowerCase(), digits = term.replace(/[\s()+-]/g, ''), hit = {};
        if (term) rows.forEach(function (r) {
          var text = [r.name, r.email, r.phone, r.grp, SV.groupLabel(r.grp)].join(' ').toLowerCase();
          if (text.indexOf(term) >= 0 || (/^\d{3,}$/.test(digits) && String(r.phone || '').replace(/\D/g, '').indexOf(digits) >= 0)) hit[keyOf(r)] = 1;
        });
        return rows.filter(function (r) { var mm = String(r.grp).match(/^(.+) \((.+)\)$/), lk = mm ? mm[1] : r.grp; return RANK[r.lead] <= mx && (!lf || lk === lf) && (!term || hit[keyOf(r)]); });
      }
      function split(g) { var mm = String(g).match(/^(.+) \((.+)\)$/); return mm ? [mm[1], mm[2]] : [g, '']; }
      expBtn.addEventListener('click', function () {
        function q(v) { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
        var lines = [['Language', 'Dialect', 'Vendor', 'Phone', 'Email', 'Available', 'Ready within', 'Note', 'Joined'].join(',')];
        filtered().forEach(function (r) { var s = split(r.grp); lines.push([s[0], s[1], r.name, r.phone, r.email, r.available, r.lead, r.note, String(r.joined_at || '').slice(0, 10)].map(q).join(',')); });
        var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var a = h('a', { href: URL.createObjectURL(blob), download: 'vendor-capacity.csv' }); document.body.appendChild(a); a.click(); document.body.removeChild(a);
      });
      function drawVendors() {
        var list = filtered(), by = {}, order = [];
        list.forEach(function (r) { var k = r.email || r.name; if (!by[k]) { by[k] = { name: r.name, phone: r.phone, email: r.email, joined: r.joined_at || '', n: 0, rows: [] }; order.push(k); } by[k].n += r.available; by[k].rows.push(r); });
        order.sort(function (x, y) { var a = by[x].joined, b = by[y].joined; return a !== b ? (a < b ? 1 : -1) : (by[x].name < by[y].name ? -1 : 1); });
        if (!order.length) { out.appendChild(h('p', { class: 'muted', id: 'cap_empty', text: t('cap_empty') })); return; }
        order.forEach(function (k) {
          var v = by[k];
          var tb = SV.table([t('su_lang_col'), t('cap_count'), t('cap_lead'), t('cap_note')], v.rows.slice().sort(function (a, b) { return a.grp < b.grp ? -1 : 1; }).map(function (r) { return [SV.groupLabel(r.grp), String(r.available), SV.leadLabel(r.lead), r.note || '']; }));
          function link(href, text) { return h('a', { href: href, dir: 'ltr', text: text }); }
          out.appendChild(h('div', { class: 'card', style: 'margin-top:1rem' }, h('h3', { text: v.name }),
            h('div', { class: 'row' }, v.email ? link('mailto:' + v.email, v.email) : null, v.phone ? link('tel:' + v.phone.replace(/[^\d+]/g, ''), v.phone) : null),
            v.joined ? h('p', { class: 'small', text: t('cap_joined') + ': ' + new Date(v.joined).toLocaleDateString(SV.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) }) : null,
            h('p', { class: 'muted small', text: v.rows.length + ' ' + t('cap_langs_n') + ' \u00b7 ' + t('cap_total') + ': ' + v.n }), tb));
        });
      }
      function draw() {
        SV.clear(out);
        if (viewSel.value === 'vendor') { drawVendors(); return; }
        var by = {}, order = [];
        filtered().forEach(function (r) {
          var mm = String(r.grp).match(/^(.+) \((.+)\)$/), lk = mm ? mm[1] : r.grp;
          if (!by[lk]) { by[lk] = { n: 0, g: {} }; order.push(lk); }
          by[lk].n += r.available; (by[lk].g[r.grp] = by[lk].g[r.grp] || []).push(r);
        });
        order.sort(function (a, b) { var x = known.indexOf(a), y = known.indexOf(b); return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || (a < b ? -1 : 1); });
        if (!order.length) { out.appendChild(h('p', { class: 'muted', id: 'cap_empty', text: t('cap_empty') })); return; }
        var trs = [];
        order.forEach(function (lk) {
          trs.push([h('b', { text: SV.langLabel(lk) }), h('b', { text: String(by[lk].n) }), '', '']);
          Object.keys(by[lk].g).sort().forEach(function (g) {
            var list = by[lk].g[g], tot = list.reduce(function (n, r) { return n + r.available; }, 0);
            trs.push([h('span', { style: 'padding-inline-start:1rem', text: SV.groupLabel(g) }), String(tot), '', '']);
            list.forEach(function (r) {
              trs.push([h('span', { class: 'muted small', style: 'padding-inline-start:2rem', text: r.name + (r.phone ? ' \u00b7 ' + r.phone : '') + (r.email ? ' \u00b7 ' + r.email : '') }), String(r.available), SV.leadLabel(r.lead), r.note || '']);
            });
          });
        });
        out.appendChild(SV.table([t('su_lang_col'), t('cap_total'), t('cap_lead'), t('cap_note')], trs));
      }
      search.addEventListener('input', draw); maxSel.addEventListener('change', draw); langSel.addEventListener('change', draw); viewSel.addEventListener('change', draw); draw();
      ctx.set(h('div', null, h('h1', { text: t('cap_all_title') }), h('p', { class: 'muted', text: t('cap_all_intro') }),
        h('div', { class: 'card' }, h('div', { class: 'row' }, SV.field(t('cap_search'), search), SV.field(t('cap_view'), viewSel), SV.field(t('cap_filter_lang'), langSel), SV.field(t('cap_filter_lead'), maxSel), expBtn), out)));
    });
  };
})();

(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var STS = ['requested', 'confirmed', 'delivered', 'cancelled'];
  SV.tabs = SV.tabs || {};
  SV.tabs.staffing = function (body, p) {
    return SV.views.staffing({ set: function (el) { SV.clear(body).appendChild(el); } }, p);
  };
  SV.views.staffing = function (ctx, fixed) {
    var rpc = function (n, a) { return SV.ok(SV.sb.rpc(n, a)); };
    return Promise.all([
      fixed ? Promise.resolve([fixed]) : SV.ok(SV.sb.from('projects').select('id,name').order('created_at', { ascending: false })),
      rpc('pool_groups').catch(function () { return []; }),
      rpc('vendor_capacity_all').catch(function () { return []; })
    ]).then(function (r) {
      var projects = r[0] || [], pool = r[1] || [], caps = r[2] || [];
      if (!projects.length) { ctx.set(h('div', null, h('h1', { text: t('st_title') }), h('p', { class: 'muted', id: 'st_none', text: t('st_no_projects') }))); return; }
      var poolN = {}, capN = {}, groups = [];
      pool.forEach(function (x) { poolN[x.grp] = x.n; if (groups.indexOf(x.grp) < 0) groups.push(x.grp); });
      caps.forEach(function (x) { capN[x.grp] = (capN[x.grp] || 0) + x.available; if (groups.indexOf(x.grp) < 0) groups.push(x.grp); });
      var psel = h('select', { id: 'st_project' }, projects.map(function (p) { return h('option', { value: p.id, text: p.name }); }));
      var data = { needs: [], requests: [] };
      var over = h('div', { id: 'st_over' }), editor = h('div', { id: 'st_editor' });
      var gsel = h('select', { id: 'st_group' });
      function fillGroups() {
        var all = groups.slice(); data.needs.forEach(function (n) { if (all.indexOf(n.grp) < 0) all.push(n.grp); });
        all.sort(); var cur = gsel.value; SV.clear(gsel);
        gsel.appendChild(h('option', { value: '', text: t('st_pick') }));
        all.forEach(function (g) { gsel.appendChild(h('option', { value: g, text: SV.groupLabel(g) })); });
        gsel.value = all.indexOf(cur) >= 0 ? cur : '';
      }
      function need(g) { var n = data.needs.filter(function (x) { return x.grp === g; })[0]; return n ? n.needed : 0; }
      function sums(g) {
        var asked = 0, conf = 0;
        data.requests.forEach(function (q) { if (q.grp !== g || q.status === 'cancelled') return; asked += q.requested; if (q.status === 'confirmed' || q.status === 'delivered') conf += q.requested; });
        return { asked: asked, conf: conf };
      }
      function load() {
        return rpc('staffing_get', { p_project: psel.value }).then(function (d) { data = d || { needs: [], requests: [] }; fillGroups(); drawOver(); drawEditor(); });
      }
      function drawOver() {
        SV.clear(over);
        var gs = []; data.needs.forEach(function (n) { gs.push(n.grp); }); data.requests.forEach(function (q) { if (gs.indexOf(q.grp) < 0) gs.push(q.grp); });
        gs.sort();
        if (!gs.length) { over.appendChild(h('p', { class: 'muted', id: 'st_empty', text: t('st_empty') })); return; }
        var rows = gs.map(function (g) {
          var s = sums(g), a = h('a', { href: '#', text: SV.groupLabel(g) });
          a.addEventListener('click', function (e) { e.preventDefault(); gsel.value = g; drawEditor(); });
          return [a, String(need(g)), String(s.asked), String(s.conf), String(poolN[g] || 0), String(capN[g] || 0)];
        });
        over.appendChild(SV.table([t('st_group'), t('st_col_needed'), t('st_col_req'), t('st_col_conf'), t('st_col_free'), t('st_col_cap')], rows));
      }
      function drawEditor() {
        SV.clear(editor);
        var g = gsel.value; if (!g) return;
        var ni = h('input', { type: 'number', min: '0', max: '100000', id: 'st_needed', value: String(need(g) || '') });
        var nb = h('button', { class: 'btn', type: 'button', id: 'st_need_save', text: t('st_save') });
        nb.addEventListener('click', SV.run(nb, function () {
          return rpc('staffing_need_set', { p_project: psel.value, p_group: g, p_needed: parseInt(ni.value, 10) || 0 }).then(function () { SV.toast(t('st_saved')); return load(); });
        }));
        var s = sums(g), n = need(g);
        editor.appendChild(h('div', { class: 'card' }, h('h3', { text: SV.groupLabel(g) }),
          h('div', { class: 'row' }, SV.field(t('st_needed'), ni), nb),
          h('p', { class: 'muted small', id: 'st_total', text: t('st_total', { a: n, b: s.asked, c: s.conf, d: Math.max(0, n - s.conf) }) }),
          h('p', { class: 'muted small', id: 'st_freel', text: t('st_freel', { n: poolN[g] || 0 }) })));
        var box = h('div', { class: 'card', style: 'margin-top:1rem' }, h('h3', { text: t('st_vendors') }));
        editor.appendChild(box);
        return rpc('staffing_vendors', { p_group: g }).then(function (vs) {
          if (gsel.value !== g) return;
          if (!vs.length) { box.appendChild(h('p', { class: 'muted', id: 'st_no_vendors', text: t('st_no_vendors') })); return; }
          var trs = vs.map(function (v, i) {
            var cur = data.requests.filter(function (q) { return q.vendor_id === v.vendor_id && q.grp === g; })[0];
            var inp = h('input', { type: 'number', min: '0', max: '100000', id: 'st_req_' + i, value: cur ? String(cur.requested) : '', style: 'width:6rem' });
            var sel = h('select', { id: 'st_status_' + i }, STS.map(function (x) { return h('option', { value: x, text: t('st_s_' + x) }); }));
            sel.value = cur ? cur.status : 'requested';
            var sb = h('button', { class: 'btn ghost small', type: 'button', id: 'st_save_' + i, text: t('st_save') });
            sb.addEventListener('click', SV.run(sb, function () {
              return rpc('staffing_request_set', { p_project: psel.value, p_vendor: v.vendor_id, p_group: g, p_requested: parseInt(inp.value, 10) || 0, p_status: sel.value, p_note: null }).then(function () { SV.toast(t('st_saved')); return load(); });
            }));
            return [h('span', null, h('b', { text: v.name }), h('div', { class: 'muted small ltr', text: [v.phone, v.email].filter(Boolean).join(' \u00b7 ') })), String(v.available) + ' \u00b7 ' + SV.leadLabel(v.lead), inp, sel, sb];
          });
          box.appendChild(SV.table([t('st_col_vendor'), t('st_col_avail'), t('st_col_ask'), t('st_col_status'), ''], trs));
        });
      }
      var exp = h('button', { class: 'btn ghost', type: 'button', id: 'st_export', text: t('st_export') });
      exp.addEventListener('click', function () {
        var lines = [['Project', 'Language', 'Dialect', 'Needed', 'Vendor', 'Phone', 'Email', 'Asked', 'Status', 'Note'].join(',')];
        var pn = psel.options[psel.selectedIndex].text;
        function sp(g) { var m = String(g).match(/^(.+) \((.+)\)$/); return m ? [m[1], m[2]] : [g, '']; }
        var seen = {};
        data.requests.forEach(function (q) { seen[q.grp] = 1; var s = sp(q.grp); lines.push([pn, s[0], s[1], need(q.grp), q.name, q.phone, q.email, q.requested, q.status, q.note].map(SV.csvCell).join(',')); });
        data.needs.forEach(function (n) { if (seen[n.grp]) return; var s = sp(n.grp); lines.push([pn, s[0], s[1], n.needed, '', '', '', '', '', ''].map(SV.csvCell).join(',')); });
        SV.downloadCsv('staffing-' + pn.replace(/[^\w\u0600-\u06FF-]+/g, '_') + '.csv', lines);
      });
      psel.addEventListener('change', load); gsel.addEventListener('change', drawEditor);
      ctx.set(h('div', null, fixed ? null : h('h1', { text: t('st_title') }), h('p', { class: 'muted', text: t('st_intro') }),
        h('div', { class: 'card' }, h('div', { class: 'row' }, fixed ? null : SV.field(t('st_project'), psel), SV.field(t('st_group'), gsel), exp)),
        h('h2', { text: t('st_overview') }), over, editor));
      return load();
    });
  };
})();
