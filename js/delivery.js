/* Deliveries: build packages, release to the client, download as zip + data sheet; client portal */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var sb = function () { return SV.sb; };
  var ok = SV.ok;
  SV.tabs = SV.tabs || {};

  function count(q) { return q.then(function (r) { if (r.error) throw r.error; return r.count || 0; }); }

  // "S0001-S0050, S0100" -> function(code) -> boolean (empty text = everyone)
  function codeFilter(text) {
    var toks = String(text || '').split(/[\s,;]+/).filter(Boolean);
    if (!toks.length) return function () { return true; };
    var rules = toks.map(function (tk) {
      var m = /^([A-Za-z]*)(\d+)\s*[-–]\s*([A-Za-z]*)(\d+)$/.exec(tk);
      if (m) return { pre: m[1].toUpperCase(), a: +m[2], b: +m[4] };
      return { exact: tk.toUpperCase() };
    });
    return function (code) {
      code = String(code || '').toUpperCase();
      return rules.some(function (r) {
        if (r.exact) return code === r.exact;
        var mm = /^([A-Za-z]*)(\d+)$/.exec(code);
        return mm && mm[1] === r.pre && +mm[2] >= r.a && +mm[2] <= r.b;
      });
    };
  }

  function visibleFields(p, asClient) {
    return ((p.settings && p.settings.profile_fields) || []).filter(function (f) { return f.key !== 'name' && (!asClient || f.client_visible); });
  }

  // ---------- build and download a delivery ----------
  // Splits into parts (never splitting one participant), names files by the project rule, adds the data sheet and consent records.
  SV.downloadDelivery = function (d, p, opts, say) {
    opts = opts || {};
    var asClient = opts.asClient !== false, partSize = Math.max(20, +opts.partSize || 300);
    var naming = (p.settings && p.settings.naming) || '{code}_{position}';
    say(t('dl_loading'));
    return SV.fetchAll(function () { return sb().rpc('delivery_sheet', { p_delivery: d.id, p_as_client: asClient }); }).then(function (rows) {
      if (!rows.length) throw new Error(t('delivery_empty'));
      var used = {};
      rows.forEach(function (r) {
        var base = SV.fileName(naming, SV.fileVars(p, r));
        var nm = base + '.' + (r.format || 'wav'), n = 1;
        while (used[nm.toLowerCase()]) { n++; nm = base + '_' + n + '.' + (r.format || 'wav'); }
        used[nm.toLowerCase()] = 1; r._file = nm;
      });
      // group by participant, then cut into parts
      var groups = [], last = null;
      rows.forEach(function (r) { if (!last || last.code !== r.code) { last = { code: r.code, rows: [] }; groups.push(last); } last.rows.push(r); });
      var parts = [], cur = [];
      groups.forEach(function (g) { if (cur.length && cur.length + g.rows.length > partSize) { parts.push(cur); cur = []; } cur = cur.concat(g.rows); });
      if (cur.length) parts.push(cur);
      if (opts.each) parts = groups.map(function (g) { return g.rows; });

      var fields = visibleFields(p, asClient);
      var cols = ['delivery', 'code'].concat(asClient ? [] : ['name'], fields.map(function (f) { return f.label || f.key; }), ['position', 'sentence'].concat(SV.speedOn(p) ? ['speed'] : [], ['file', 'duration_s', 'sample_rate', 'format']));
      function sheetRows(rs) {
        return rs.map(function (r) {
          return [r.delivery, r.code].concat(asClient ? [] : [r.name], fields.map(function (f) { return (r.fields || {})[f.key]; }),
            [r.position, r.sentence].concat(SV.speedOn(p) ? [SV.speedOf(p, r.position)] : [], [r._file, r.duration_ms == null ? '' : (r.duration_ms / 1000).toFixed(2), r.sample_rate, r.format]));
        });
      }
      function consentRows(rs) {
        var seen = {}, out = [];
        rs.forEach(function (r) { if (seen[r.code]) return; seen[r.code] = 1; out.push(asClient ? [r.code, r.consent_at, r.consent_version] : [r.code, r.name, r.signed_name, r.consent_at, r.consent_version]); });
        return out;
      }
      var base = 'delivery-' + SV.pad(d.number, 2) + '-' + (SV.slug(d.name) || 'files');
      var total = parts.length;
      return parts.reduce(function (chain, part, pi) {
        return chain.then(function () {
          var files = [], done = 0, queue = part.slice(), failed = [];
          function worker() {
            var r = queue.shift(); if (!r) return Promise.resolve();
            return sb().storage.from('recordings').download(r.storage_path).then(function (res) {
              if (res.error) { failed.push(r._file); return; }
              files.push({ name: r._file, data: res.data });
            }).then(function () { done++; say(t('dl_progress', { part: pi + 1, parts: total, a: done, b: part.length })); return worker(); });
          }
          return Promise.all([worker(), worker(), worker(), worker()]).then(function () {
            if (failed.length) throw new Error(t('dl_failed', { n: failed.length, list: failed.slice(0, 3).join(', ') }));
            files.push({ name: 'data_sheet.csv', data: SV.csv(cols, sheetRows(part)) });
            files.push({ name: 'consent_records.csv', data: SV.csv(asClient ? ['code', 'consent_at', 'consent_version'] : ['code', 'name', 'signed_name', 'consent_at', 'consent_version'], consentRows(part)) });
            if (p.settings && p.settings.consent_text) files.push({ name: 'consent_text.txt', data: 'Version ' + (p.settings.consent_version || '1') + '\r\n\r\n' + p.settings.consent_text + '\r\n' });
            say(t('dl_zipping', { part: pi + 1, parts: total }));
            return SV.zip(files);
          }).then(function (blob) {
            SV.download(blob, opts.each ? base + '-' + (part[0].code || (pi + 1)) + '.zip' : total > 1 ? base + '-part-' + (pi + 1) + '-of-' + total + '.zip' : base + '.zip');
            return new Promise(function (res) { setTimeout(res, 600); });
          });
        });
      }, Promise.resolve()).then(function () { say(t('dl_done', { n: rows.length, parts: total })); });
    });
  };

  SV.downloadSheet = function (d, p, asClient) {
    return SV.fetchAll(function () { return sb().rpc('delivery_sheet', { p_delivery: d.id, p_as_client: asClient !== false }); }).then(function (rows) {
      var fields = visibleFields(p, asClient !== false), naming = (p.settings && p.settings.naming) || '{code}_{position}';
      var hideName = asClient !== false;
      var cols = ['delivery', 'code'].concat(hideName ? [] : ['name'], fields.map(function (f) { return f.label || f.key; }), ['position', 'sentence'].concat(SV.speedOn(p) ? ['speed'] : [], ['file', 'duration_s', 'sample_rate', 'format']));
      var out = rows.map(function (r) {
        return [r.delivery, r.code].concat(hideName ? [] : [r.name], fields.map(function (f) { return (r.fields || {})[f.key]; }),
          [r.position, r.sentence].concat(SV.speedOn(p) ? [SV.speedOf(p, r.position)] : [], [SV.fileName(naming, SV.fileVars(p, r)) + '.' + (r.format || 'wav'),
            r.duration_ms == null ? '' : (r.duration_ms / 1000).toFixed(2), r.sample_rate, r.format]));
      });
      SV.download(SV.csv(cols, out), 'delivery-' + SV.pad(d.number, 2) + '_data_sheet.csv');
    });
  };

  // Small download panel (parts size + who sees what) used by staff and clients.
  function downloadControls(d, p, staff) {
    var status = h('div', { class: 'muted small', style: 'margin-top:.4rem' });
    var size = h('input', { type: 'number', min: 20, value: 300, style: 'width:6.5rem' });
    var asClient = h('input', { type: 'checkbox', checked: true });
    var each = h('input', { type: 'checkbox', id: 'dl-each-' + d.id });
    var zipBtn = h('button', { class: 'btn small', type: 'button', text: t('dl_zip') });
    zipBtn.addEventListener('click', SV.run(zipBtn, function () {
      return SV.downloadDelivery(d, p, { asClient: staff ? asClient.checked : true, partSize: size.value, each: each.checked }, function (m) { status.textContent = m; });
    }));
    var shBtn = h('button', { class: 'btn ghost small', type: 'button', text: t('dl_sheet') });
    shBtn.addEventListener('click', SV.run(shBtn, function () { return SV.downloadSheet(d, p, staff ? asClient.checked : true); }));
    return h('div', null,
      h('div', { class: 'row' }, zipBtn, shBtn,
        h('label', { class: 'chk small', style: 'margin:0' }, each, t('dl_each')),
        h('label', { class: 'chk small', style: 'margin:0' }, t('part_size') + ' ', size),
        staff ? h('label', { class: 'chk small', style: 'margin:0' }, asClient, t('as_client')) : null),
      status);
  }

  // Table of the items in a delivery (data as the client sees it), with play buttons and optional client review.
  function itemsTable(d, p, opts) {
    opts = opts || {};
    var box = h('div', null, h('p', { class: 'muted', text: '…' }));
    var fields = visibleFields(p, opts.asClient !== false);
    Promise.all([
      SV.fetchAll(function () { return sb().rpc('delivery_sheet', { p_delivery: d.id, p_as_client: opts.asClient !== false }); }),
      opts.review ? SV.fetchAll(function () { return sb().from('recordings').select('id,storage_path,client_status,status').eq('project_id', p.id).eq('superseded', false); }) : Promise.resolve([])
    ]).then(function (r) {
      var rows = r[0], recBy = {}; r[1].forEach(function (x) { recBy[x.storage_path] = x; });
      var shown = rows.slice(0, 300);
      var showName = opts.asClient === false;
      var head = (showName ? ['code', 'name'] : ['code']).map(function (k) { return t(k); }).concat(fields.map(function (f) { return f.label || f.key; }), ['#', t('sentence'), '']);
      if (opts.review) head.push(t('your_review'));
      var trs = shown.map(function (x) {
        var audio = h('div'), play = h('button', { class: 'btn ghost small', type: 'button', text: t('play') });
        play.addEventListener('click', SV.run(play, function () { return SV.signedUrl(x.storage_path).then(function (u) { SV.clear(audio).appendChild(h('audio', { controls: true, autoplay: true, src: u })); }); }));
        var cells = [h('span', { class: 'ltr', text: x.code })].concat(showName ? [x.name || ''] : [], fields.map(function (f) { return String((x.fields || {})[f.key] == null ? '' : x.fields[f.key]); }),
          [String(x.position), h('span', { dir: 'auto', text: x.sentence }), h('div', null, play, audio)]);
        if (opts.review) {
          var rc = recBy[x.storage_path], cell = h('div');
          var draw = function () {
            SV.clear(cell);
            if (!rc) return;
            if (rc.client_status) { cell.appendChild(SV.statusChip(rc.client_status)); return; }
            var rs = SV.reasonSelect(); rs.hidden = true;
            var ac = h('button', { class: 'btn ok small', type: 'button', text: t('approve') }), rj = h('button', { class: 'btn bad small', type: 'button', text: t('reject') });
            var cf = h('button', { class: 'btn bad small', type: 'button', text: t('confirm_reject'), hidden: true });
            ac.addEventListener('click', SV.run(ac, function () { return ok(sb().rpc('review_recording', { p_rec: rc.id, p_decision: 'accept', p_reason: null, p_stage: 'client' })).then(function () { rc.client_status = 'approved'; draw(); }); }));
            rj.addEventListener('click', function () { rs.hidden = false; cf.hidden = false; rj.hidden = true; });
            cf.addEventListener('click', SV.run(cf, function () { return ok(sb().rpc('review_recording', { p_rec: rc.id, p_decision: 'reject', p_reason: rs.value(), p_stage: 'client' })).then(function () { rc.client_status = 'rejected'; draw(); }); }));
            cell.appendChild(h('div', { class: 'row' }, ac, rj, cf)); cell.appendChild(rs);
          };
          draw(); cells.push(cell);
        }
        return cells;
      });
      SV.clear(box).appendChild(h('div', null, SV.table(head, trs), rows.length > shown.length ? h('p', { class: 'muted small', text: t('showing_first', { n: shown.length }) }) : null));
    }).catch(function (e) { SV.clear(box).appendChild(SV.msg('bad', SV.errText(e))); });
    return box;
  }

  // ---------- staff: deliveries tab ----------
  SV.tabs.deliveries = function (body, p) {
    return Promise.all([
      ok(sb().from('deliveries').select('*').eq('project_id', p.id).order('number', { ascending: false })),
      ok(sb().rpc('member_progress', { p_project: p.id }))
    ]).then(function (r) {
      var list = r[0], prog = r[1], el = h('div');
      el.appendChild(buildCard(p, list, prog));
      el.appendChild(h('h2', { text: t('deliveries') }));
      if (!list.length) el.appendChild(h('p', { class: 'muted', text: t('no_deliveries') }));
      var counts = {};
      Promise.all(list.map(function (d) { return count(sb().from('delivery_items').select('recording_id', { count: 'exact', head: true }).eq('delivery_id', d.id)).then(function (n) { counts[d.id] = n; }); })).then(function () {
        list.forEach(function (d) {
          var released = !!d.released_at, prev = h('div');
          var rel = h('button', { class: released ? 'btn ghost small' : 'btn ok small', type: 'button', text: released ? t('unrelease') : t('release') });
          rel.addEventListener('click', SV.run(rel, function () {
            if (!confirm(t(released ? 'confirm_unrelease' : 'confirm_release', { name: d.name }))) return;
            return ok(sb().from('deliveries').update({ released_at: released ? null : new Date().toISOString() }).eq('id', d.id)).then(function () { SV.go(location.hash); });
          }));
          var pv = h('button', { class: 'btn ghost small', type: 'button', text: t('preview'), onclick: function () { SV.clear(prev).appendChild(itemsTable(d, p, { asClient: true })); } });
          var del = h('button', { class: 'btn ghost small', type: 'button', text: t('delete'), hidden: released });
          del.addEventListener('click', SV.run(del, function () {
            if (!confirm(t('confirm_delete_delivery', { name: d.name }))) return;
            return ok(sb().from('deliveries').delete().eq('id', d.id)).then(function () { SV.go(location.hash); });
          }));
          el.appendChild(h('div', { class: 'card' },
            h('div', { class: 'row between' }, h('b', { text: '#' + d.number + ' · ' + d.name }), released ? SV.chip('ok', t('released')) : SV.chip('warn', t('not_released'))),
            h('div', { class: 'muted small', text: t('n_files', { n: counts[d.id] || 0 }) + (d.released_at ? ' · ' + SV.fmtDate(d.released_at) : '') + (d.note ? ' · ' + d.note : '') }),
            h('div', { class: 'row', style: 'margin:.6rem 0' }, rel, pv, del), downloadControls(d, p, true), prev));
        });
      });
      SV.clear(body).appendChild(el);
    });
  };

  function buildCard(p, existing, prog) {
    var name = h('input', { type: 'text', value: t('delivery_default', { n: existing.length + 1 }) }), note = h('input', { type: 'text', placeholder: t('note') });
    var codes = h('input', { type: 'text', placeholder: 'S0001-S0050, S0100', dir: 'ltr' });
    var from = h('input', { type: 'date' }), to = h('input', { type: 'date' });
    var complete = h('input', { type: 'checkbox' }), fresh = h('input', { type: 'checkbox', checked: true });
    var out = h('div'), prevBtn = h('button', { class: 'btn ghost', type: 'button', text: t('preview_selection') });
    var picked = null;
    prevBtn.addEventListener('click', SV.run(prevBtn, function () {
      var want = codeFilter(codes.value);
      return Promise.all([
        SV.fetchAll(function () { return sb().from('project_members').select('id,code,profile,consent_at,signature_name').eq('project_id', p.id).eq('role', 'participant').order('code'); }),
        SV.fetchAll(function () {
          var q = sb().from('recordings').select('id,member_id,created_at').eq('project_id', p.id).eq('superseded', false).eq('status', 'accepted').order('created_at');
          if (from.value) q = q.gte('created_at', from.value + 'T00:00:00'); if (to.value) q = q.lte('created_at', to.value + 'T23:59:59');
          return q;
        }),
        existing.length ? SV.fetchAll(function () { return sb().from('delivery_items').select('recording_id').in('delivery_id', existing.map(function (d) { return d.id; })); }) : []
      ]).then(function (x) {
        var members = {}; x[0].forEach(function (m) { members[m.id] = m; });
        var done = {}; x[2].forEach(function (i) { done[i.recording_id] = 1; });
        var pg = {}; prog.forEach(function (m) { pg[m.member_id] = m; });
        var recs = x[1].filter(function (r) {
          var m = members[r.member_id]; if (!m || !want(m.code)) return false;
          if (fresh.checked && done[r.id]) return false;
          if (complete.checked) { var q = pg[r.member_id]; if (!q || q.assigned === 0 || q.accepted < q.assigned) return false; }
          return true;
        });
        var ppl = {}; recs.forEach(function (r) { ppl[r.member_id] = 1; });
        var problems = [], warns = [];
        var reqFields = ((p.settings && p.settings.profile_fields) || []).filter(function (f) { return f.required; });
        Object.keys(ppl).forEach(function (id) {
          var m = members[id];
          if (!m.consent_at || !m.signature_name) problems.push(t('chk_no_consent', { code: m.code }));
          reqFields.forEach(function (f) { if (!m.profile || m.profile[f.key] == null || m.profile[f.key] === '') problems.push(t('chk_missing_field', { code: m.code, field: f.label || f.key })); });
          var q = pg[id]; if (q && q.accepted < q.assigned) warns.push(t('chk_partial', { code: m.code, a: q.accepted, b: q.assigned }));
        });
        picked = { recs: recs, blocked: problems.length > 0 };
        SV.clear(out);
        out.appendChild(SV.msg(recs.length ? 'ok' : 'warn', t('selection_result', { a: recs.length, b: Object.keys(ppl).length })));
        if (problems.length) out.appendChild(h('div', { class: 'msg bad' }, h('b', { text: t('chk_blocking') }), h('ul', null, problems.slice(0, 15).map(function (s) { return h('li', { text: s }); })), problems.length > 15 ? h('div', { text: '… +' + (problems.length - 15) }) : null));
        if (warns.length) out.appendChild(h('div', { class: 'msg warn' }, h('b', { text: t('chk_warnings') }), h('ul', null, warns.slice(0, 10).map(function (s) { return h('li', { text: s }); })), warns.length > 10 ? h('div', { text: '… +' + (warns.length - 10) }) : null));
        if (!problems.length && recs.length) {
          var mk = h('button', { class: 'btn', type: 'button', text: t('create_delivery', { n: recs.length }) });
          mk.addEventListener('click', SV.run(mk, function () {
            return ok(sb().from('deliveries').insert({ project_id: p.id, name: name.value.trim() || t('delivery_default', { n: existing.length + 1 }), note: note.value.trim() || null, created_by: SV.user.id }).select('id').single()).then(function (d) {
              var rows = recs.map(function (r) { return { delivery_id: d.id, recording_id: r.id }; });
              return SV.inChunks(rows, 500).reduce(function (pr, ch) { return pr.then(function () { return ok(sb().from('delivery_items').insert(ch)); }); }, Promise.resolve());
            }).then(function () { SV.toast(t('saved')); SV.go(location.hash); });
          }));
          out.appendChild(mk);
        }
      });
    }));
    return h('div', { class: 'card' }, h('h3', { text: t('new_delivery') }), h('p', { class: 'muted small', text: t('new_delivery_hint' ) }),
      SV.field(t('delivery_name'), name), SV.field(t('note'), note), SV.field(t('codes_filter'), codes, t('codes_hint')),
      h('div', { class: 'row' }, SV.field(t('date_from'), from), SV.field(t('date_to'), to)),
      h('label', { class: 'chk', style: 'margin-top:.7rem' }, fresh, t('only_new')),
      h('label', { class: 'chk' }, complete, t('only_complete')),
      h('div', { style: 'margin:1rem 0' }, prevBtn), out);
  }

  // ---------- client portal ----------
  SV.clientView = function (ctx, m, p) {
    return Promise.all([
      ok(sb().rpc('project_summary', { p_project: p.id })),
      ok(sb().rpc('member_progress', { p_project: p.id })),
      ok(sb().from('deliveries').select('*').eq('project_id', p.id).order('number', { ascending: false }))
    ]).then(function (r) {
      var s = r[0], prog = r[1], dels = r[2], review = !!(p.settings && p.settings.client_review_enabled);
      var el = h('div');
      el.appendChild(h('h1', { text: p.name }));
      el.appendChild(h('div', { class: 'muted small', style: 'margin:-.6rem 0 1rem', text: [p.language, p.dialect].filter(Boolean).join(' · ') }));
      el.appendChild(h('div', { class: 'grid' }, SV.stat(s.participants + (p.target_participants ? ' / ' + p.target_participants : ''), t('st_participants')), SV.stat(s.signed, t('st_signed')),
        SV.stat(s.recordings, t('st_recordings')), SV.stat(s.accepted, t('st_accepted_n'))));
      el.appendChild(h('h2', { text: t('deliveries') }));
      if (!dels.length) el.appendChild(h('p', { class: 'muted', text: t('client_nothing_yet') }));
      dels.forEach(function (d) {
        var box = h('div');
        el.appendChild(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('b', { text: '#' + d.number + ' · ' + d.name }), h('span', { class: 'muted small', text: SV.fmtDate(d.released_at) })),
          d.note ? h('div', { class: 'muted small', text: d.note }) : null,
          h('div', { class: 'row', style: 'margin:.6rem 0' }, h('button', { class: 'btn ghost small', type: 'button', text: t('show_files'), onclick: function () { SV.clear(box).appendChild(itemsTable(d, p, { asClient: true, review: review })); } })),
          downloadControls(d, p, false), box));
      });
      el.appendChild(h('h2', { text: t('progress') }));
      el.appendChild(prog.length ? SV.table([t('code'), t('name'), t('progress')], prog.map(function (x) {
        return [h('span', { class: 'ltr', text: x.code || '' }), x.display_name || '', h('div', null, h('div', { class: 'small', text: x.submitted + ' / ' + x.assigned }), SV.bar(x.submitted, x.assigned))];
      })) : h('p', { class: 'muted', text: t('empty') }));
      ctx.set(el);
    });
  };
})();
