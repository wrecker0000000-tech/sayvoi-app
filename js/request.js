/* Project requests: the public "start a project" page (#/request) and the owner's inbox (#/requests) */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var sb = function () { return SV.sb; };
  SV.views = SV.views || {};

  var SERVICES = ['voice', 'transcription', 'translation', 'segmentation', 'dubbing', 'other'];
  var INTENTS = ['not_sure', 'pilot', 'full'];
  var METHODS = ['email', 'whatsapp', 'telegram', 'linkedin', 'phone'];
  var STATUSES = ['new', 'contacted', 'quoted', 'pilot', 'won', 'lost'];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  function opts(list, prefix, blank) {
    var o = blank ? [h('option', { value: '', text: '\u2014' })] : [];
    return o.concat(list.map(function (k) { return h('option', { value: k, text: t(prefix + k) }); }));
  }
  function errKey(e) {
    var m = /sv_([a-z_]+)/.exec(String((e && e.message) || e || ''));
    return m && SV.dict[SV.lang] && SV.dict[SV.lang]['rq_e_' + m[1]] ? 'rq_e_' + m[1] : null;
  }
  function safeUrl(u) { return /^https?:\/\/[^\s]+$/i.test(u || '') ? u : null; }

  // ---------- public page ----------
  SV.views.request = function (ctx) {
    var f = {};
    function txt(k, o) { f[k] = h('input', Object.assign({ type: 'text', id: 'rq_' + k }, o || {})); return f[k]; }
    txt('name', { maxlength: '80', autocomplete: 'name' });
    txt('email', { type: 'email', maxlength: '160', autocomplete: 'email', dir: 'ltr', inputmode: 'email' });
    txt('company', { maxlength: '120', autocomplete: 'organization' });
    f.service = h('select', { id: 'rq_service' }, opts(SERVICES, 'rq_svc_'));
    txt('languages', { dir: 'auto', maxlength: '300', placeholder: t('rq_languages_ph') });
    txt('volume', { dir: 'auto', maxlength: '120', placeholder: t('rq_volume_ph') });
    f.intent = h('select', { id: 'rq_intent' }, opts(INTENTS, 'rq_int_'));
    f.deadline = h('input', { type: 'date', id: 'rq_deadline', dir: 'ltr' });
    txt('guidelines_url', { type: 'url', maxlength: '500', dir: 'ltr', placeholder: 'https://' });
    f.details = h('textarea', { id: 'rq_details', maxlength: '2000', rows: '6' });
    f.method = h('select', { id: 'rq_method' }, opts(METHODS, 'rq_m_', true));
    txt('handle', { maxlength: '120', dir: 'ltr' });
    f.nda = h('input', { type: 'checkbox', id: 'rq_nda' });
    f.consent = h('input', { type: 'checkbox', id: 'rq_consent' });
    // spam trap: hidden from people, bots fill it
    f.website = h('input', { type: 'text', id: 'rq_website', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true', style: 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);opacity:0;pointer-events:none' });
    if (SV.user && SV.user.email) f.email.value = SV.user.email;
    var msg = h('div', { id: 'rq_msg' });
    var btn = h('button', { class: 'btn', type: 'submit', id: 'rq_send', text: t('rq_send') });
    var mine = h('div', { id: 'rq_mine' });

    function val(k) { return (f[k].value || '').trim(); }
    function submit() {
      SV.clear(msg);
      var need = ['name', 'email', 'company', 'languages', 'volume', 'details'];
      for (var i = 0; i < need.length; i++) if (!val(need[i])) { msg.appendChild(SV.msg('bad', t('rq_e_required', { f: t('rq_' + need[i]) }))); f[need[i]].focus(); return Promise.resolve(); }
      if (!EMAIL_RE.test(val('email'))) { msg.appendChild(SV.msg('bad', t('rq_e_invalid_email'))); return Promise.resolve(); }
      if (val('details').length < 20) { msg.appendChild(SV.msg('bad', t('rq_e_invalid_details'))); return Promise.resolve(); }
      if (val('guidelines_url') && !safeUrl(val('guidelines_url'))) { msg.appendChild(SV.msg('bad', t('rq_e_invalid_url'))); return Promise.resolve(); }
      if (!f.consent.checked) { msg.appendChild(SV.msg('bad', t('rq_e_consent'))); return Promise.resolve(); }
      var p = {
        name: val('name'), email: val('email').toLowerCase(), company: val('company'), service: f.service.value, languages: val('languages'), volume: val('volume'),
        intent: f.intent.value, deadline: f.deadline.value || '', guidelines_url: val('guidelines_url'), details: val('details'),
        contact_method: f.method.value || '', contact_handle: f.method.value && f.method.value !== 'email' ? val('handle') : '',
        needs_nda: f.nda.checked ? 'true' : 'false', consent: 'true', locale: SV.lang, website: f.website.value
      };
      return Promise.resolve(sb().rpc('submit_project_request', { p: p })).then(function (r) {
        if (r.error) { var k = errKey(r.error); msg.appendChild(SV.msg('bad', k ? t(k) : t('rq_e_generic'))); return; }
        thanks(r.data && r.data.ref, p);
      }, function () { msg.appendChild(SV.msg('bad', t('rq_e_generic'))); });
    }
    function thanks(ref, p) {
      ctx.set(h('div', { class: 'card', id: 'rq_thanks', style: 'max-width:40rem;margin:2rem auto' },
        h('h1', { text: t('rq_thanks_title') }),
        h('p', { text: t('rq_thanks_body', { email: p.email }) }),
        ref ? h('p', null, t('rq_ref'), ' ', h('b', { class: 'ltr', id: 'rq_ref', text: ref })) : null,
        h('p', { class: 'muted', text: t('rq_reply') }),
        h('div', { class: 'row', style: 'margin-top:1rem' },
          h('button', { class: 'btn ghost', type: 'button', id: 'rq_again', text: t('rq_again'), onclick: function () { SV.views.request(ctx); } }),
          SV.user ? h('a', { class: 'btn ghost', href: '#/', text: t('nav_home') }) : null)));
    }
    var lang = SV.user ? null : h('div', { class: 'row', style: 'justify-content:flex-end;margin-bottom:.6rem' },
      h('button', { class: 'btn ghost small', type: 'button', id: 'rq_lang', text: SV.lang === 'ar' ? 'English' : 'العربية', onclick: function () { SV.setLang(SV.lang === 'ar' ? 'en' : 'ar'); } }));
    var form = h('form', { class: 'card', novalidate: true, style: 'margin-top:1rem', onsubmit: SV.run(btn, submit) },
      h('p', { class: 'muted small', text: t('rq_form_intro') }),
      h('div', { class: 'row' }, SV.field(t('rq_name') + ' *', f.name), SV.field(t('rq_email') + ' *', f.email)),
      SV.field(t('rq_company') + ' *', f.company),
      h('div', { class: 'row' }, SV.field(t('rq_service') + ' *', f.service), SV.field(t('rq_intent') + ' *', f.intent)),
      SV.field(t('rq_languages') + ' *', f.languages, t('rq_languages_hint')),
      h('div', { class: 'row' }, SV.field(t('rq_volume') + ' *', f.volume), SV.field(t('rq_deadline'), f.deadline)),
      SV.field(t('rq_guidelines'), f.guidelines_url),
      SV.field(t('rq_details') + ' *', f.details, t('rq_details_hint')),
      h('div', { class: 'row' }, SV.field(t('rq_method'), f.method), SV.field(t('rq_handle'), f.handle)),
      h('label', { class: 'chk', style: 'margin-top:.7rem' }, f.nda, t('rq_nda')),
      h('label', { class: 'chk' }, f.consent, t('rq_consent')),
      f.website, msg, h('div', { style: 'margin-top:1rem' }, btn));
    ctx.set(h('div', { id: 'request', style: 'max-width:44rem;margin:0 auto' }, lang,
      h('div', { class: 'muted small', text: t('rq_eyebrow') }),
      h('h1', { text: t('rq_title') }), h('p', { text: t('rq_intro') }),
      h('p', { class: 'muted small', text: t('rq_trust') }), h('p', { class: 'muted', text: t('rq_lang_line') }),
      h('div', { class: 'card' }, h('h3', { text: t('rq_how') }), h('ol', null, h('li', { text: t('rq_h1') }), h('li', { text: t('rq_h2') }), h('li', { text: t('rq_h3') }))),
      form, mine));
    if (SV.user) {
      Promise.resolve(sb().rpc('my_requests')).then(function (r) {
        var list = (r && r.data) || [];
        if (!list.length) return;
        mine.appendChild(h('h2', { text: t('rq_mine') }));
        mine.appendChild(SV.table([t('rq_ref'), t('rq_company'), t('rq_service'), t('status'), ''], list.map(function (x) {
          return [h('span', { class: 'ltr', text: x.ref }), x.company, t('rq_svc_' + x.service), t('rq_st_' + x.status), SV.fmtDate(x.created_at)];
        })));
      }).catch(function () { /* optional list */ });
    }
    return Promise.resolve();
  };

  // ---------- owner inbox ----------
  SV.views.requests = function (ctx) {
    return Promise.resolve(sb().rpc('owner_requests')).then(function (r) {
      if (r.error) throw r.error;
      var all = r.data || [], filter = h('select', { id: 'rq_filter' }, [h('option', { value: '', text: t('rq_all') })].concat(STATUSES.map(function (s) { return h('option', { value: s, text: t('rq_st_' + s) + ' (' + all.filter(function (x) { return x.status === s; }).length + ')' }); })));
      filter.value = 'new';
      var list = h('div', { id: 'rq_list' });
      function draw() {
        SV.clear(list);
        var rows = all.filter(function (x) { return !filter.value || x.status === filter.value; });
        if (!rows.length) { list.appendChild(h('p', { class: 'muted', text: t('empty') })); return; }
        rows.forEach(function (x) { list.appendChild(card(x)); });
      }
      function card(x) {
        var st = h('select', { class: 'rq_status' }, STATUSES.map(function (s) { return h('option', { value: s, text: t('rq_st_' + s) }); }));
        st.value = x.status;
        var notes = h('textarea', { rows: '3', maxlength: '2000', class: 'rq_notes', placeholder: t('rq_notes') }); notes.value = x.notes || '';
        var save = h('button', { class: 'btn small', type: 'button', text: t('save') });
        save.addEventListener('click', SV.run(save, function () {
          return Promise.resolve(sb().rpc('owner_request_update', { p_id: x.id, p_status: st.value, p_notes: notes.value })).then(function (res) {
            if (res.error) throw res.error;
            x.status = st.value; x.notes = notes.value.trim() || null; SV.toast(t('saved'));
          });
        }));
        var url = safeUrl(x.guidelines_url);
        var mail = 'mailto:' + encodeURIComponent(x.email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Re: ' + x.ref + ' ' + x.company);
        return h('div', { class: 'card rq_card' },
          h('div', { class: 'row between' }, h('b', null, h('span', { class: 'ltr', text: x.ref }), ' \u00b7 ', x.company), h('span', { class: 'muted small', text: SV.fmtDate(x.created_at) })),
          h('div', { class: 'small' }, x.name, ' \u00b7 ', h('a', { class: 'ltr', href: mail, text: x.email })),
          h('div', { class: 'small muted' }, t('rq_svc_' + x.service), ' \u00b7 ', t('rq_int_' + x.intent), x.needs_nda ? ' \u00b7 NDA' : '', x.deadline ? ' \u00b7 ' + x.deadline : ''),
          h('div', { class: 'small' }, h('b', { text: t('rq_languages') + ': ' }), x.languages, ' \u00b7 ', h('b', { text: t('rq_volume') + ': ' }), x.volume),
          h('p', { style: 'white-space:pre-wrap', text: x.details }),
          url ? h('div', { class: 'small' }, h('a', { href: url, target: '_blank', rel: 'noopener noreferrer', class: 'ltr', text: url })) : (x.guidelines_url ? h('div', { class: 'small muted ltr', text: x.guidelines_url }) : null),
          x.contact_method ? h('div', { class: 'small muted', text: t('rq_method') + ': ' + t('rq_m_' + x.contact_method) + (x.contact_handle ? ' \u2013 ' + x.contact_handle : '') }) : null,
          h('div', { class: 'row', style: 'margin-top:.6rem' }, st, save), h('div', { style: 'margin-top:.5rem' }, notes));
      }
      filter.addEventListener('change', draw); draw();
      ctx.set(h('div', { id: 'requests' }, h('h1', { text: t('nav_requests') }), h('p', { class: 'muted', text: t('rq_owner_hint', { url: location.origin + location.pathname + '#/request' }) }),
        h('div', { style: 'margin:.8rem 0' }, filter), list));
    });
  };
})();
