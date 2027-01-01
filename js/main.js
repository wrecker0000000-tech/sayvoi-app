/* App start: sign-in with an email code, routing, home screen */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  SV.views = SV.views || {};
  SV.nav = 0;

  var cfg = window.SV_CONFIG;
  SV.sb = window.supabase.createClient(cfg.url, cfg.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
  });
  var sb = SV.sb;

  SV.isStaff = function () { return !!(SV.profile && SV.profile.staff_role); };
  SV.isOwner = function () { return !!(SV.profile && SV.profile.staff_role === 'owner'); };

  // ---- page chrome ----
  function chrome() {
    var top = SV.$('top');
    top.hidden = !SV.user;
    SV.$('langbtn').textContent = SV.lang === 'ar' ? 'English' : 'العربية';
    SV.$('outbtn').textContent = t('sign_out');
    SV.$('who').textContent = SV.user ? SV.user.email : '';
    var nav = SV.clear(SV.$('topnav')), here = location.hash || '#/';
    if (!SV.user) return;
    var items = [['#/', t('nav_home')]];
    if (SV.isOwner()) { items.push(['#/pool', t('nav_pool')]); items.push(['#/capacity', t('nav_capacity')]); items.push(['#/team', t('nav_team')]); items.push(['#/requests', t('nav_requests')]); }
    items.push(['#/guide', t('nav_guide')]);
    items.forEach(function (it) {
      var on = it[0] === '#/' ? here === '#/' || here === '' : here.indexOf(it[0]) === 0;
      nav.appendChild(h('a', { href: it[0], class: on ? 'on' : '' , text: it[1] }));
    });
  }
  SV.setLang = function (l) {
    SV.lang = l;
    try { localStorage.setItem('sv_lang', l); } catch (e) { /* ignore */ }
    document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    chrome(); if (SV.started) route();
  };
  SV.$('langbtn').addEventListener('click', function () { SV.setLang(SV.lang === 'ar' ? 'en' : 'ar'); });
  SV.$('outbtn').addEventListener('click', function () {
    sb.auth.signOut().then(function () { SV.user = null; SV.profile = null; location.hash = '#/'; boot(); });
  });

  // ---- sign in ----
  // Everyone signs in with email + password. The e-mailed code is only for the first time
  // (creating the password) and for "forgot password".
  function showLogin(prefillEmail, step) {
    chrome();
    var main = SV.$('main');
    if (step === 'otp' || step === 2) return showCode(prefillEmail, step === 2);
    var email = h('input', { type: 'email', id: 'em', autocomplete: 'email', inputmode: 'email', dir: 'ltr', value: prefillEmail || '', placeholder: 'name@example.com' });
    var pw = h('input', { type: 'password', id: 'pw', autocomplete: 'current-password', dir: 'ltr' });
    var btn = h('button', { class: 'btn', type: 'submit', text: t('sign_in') });
    var form = h('form', { class: 'card login', novalidate: true, onsubmit: SV.run(btn, function () {
      var e = email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { SV.toast(t('bad_email')); return Promise.resolve(); }
      if (!pw.value) { SV.toast(t('pw_needed')); return Promise.resolve(); }
      return sb.auth.signInWithPassword({ email: e, password: pw.value }).then(function (r) {
        if (r.error) { SV.toast(/invalid login/i.test(r.error.message || '') ? t('bad_login') : SV.errText(r.error)); return; }
        return boot();
      });
    }) },
      h('h1', { text: t('login_title') }), h('p', { class: 'muted', text: t('login_pw_intro' ) }),
      SV.field(t('email'), email), SV.field(t('password'), pw),
      h('div', { style: 'margin-top:1rem' }, btn),
      h('div', { class: 'card', style: 'margin-top:1.2rem;background:transparent' },
        h('p', { class: 'muted small', text: t('no_account_yet') }),
        h('div', { class: 'row' },
          h('button', { class: 'btn ghost', id: 'firsttime', type: 'button', text: t('create_account'), onclick: function () { showLogin(email.value.trim().toLowerCase(), 'otp'); } }),
          h('button', { class: 'btn ghost', id: 'forgotpw', type: 'button', text: t('forgot_pw'), onclick: function () { showLogin(email.value.trim().toLowerCase(), 'otp'); } }))),
      h('p', { class: 'muted small', style: 'margin-top:1rem' }, t('rq_login_link'), ' ', h('a', { href: '#/request', id: 'rq_link', text: t('rq_title') })));
    SV.clear(main).appendChild(form);
    (prefillEmail ? pw : email).focus();
  }

  // step 1: ask for the e-mail and send the code; step 2 (isCode): enter the code
  function showCode(prefillEmail, isCode) {
    var email = h('input', { type: 'email', id: 'em', autocomplete: 'email', inputmode: 'email', dir: 'ltr', value: prefillEmail || '', placeholder: 'name@example.com' });
    var code = h('input', { type: 'text', id: 'otp', class: 'code-in', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 10, placeholder: '••••••' });
    var box = h('div', { class: 'card login' });
    var sendBtn = h('button', { class: 'btn', type: 'submit', text: t('send_code') });
    var verBtn = h('button', { class: 'btn', type: 'submit', text: t('verify') });
    var back = h('p', null, h('button', { class: 'btn ghost small', type: 'button', text: t('back_to_signin'), onclick: function () { showLogin(prefillEmail); } }));
    function sendCode() {
      var e = email.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) { SV.toast(t('bad_email')); return Promise.resolve(); }
      return SV.ok(sb.auth.signInWithOtp({ email: e, options: { shouldCreateUser: true } })).then(function () { showCode(e, true); });
    }
    var f1 = h('form', { novalidate: true, onsubmit: SV.run(sendBtn, sendCode) },
      h('h1', { text: t('create_title') }), h('p', { class: 'muted', text: t('first_time_intro') }),
      SV.field(t('email'), email), h('div', { style: 'margin-top:1rem' }, sendBtn), back);
    var f2 = h('form', { novalidate: true, onsubmit: SV.run(verBtn, function () {
        var tok = code.value.replace(/\s+/g, '');
        if (tok.length < 6) { SV.toast(t('bad_code')); return Promise.resolve(); }
        return SV.ok(sb.auth.verifyOtp({ email: prefillEmail, token: tok, type: 'email' })).then(function () { return boot(); });
      }) },
      h('h1', { text: t('code_title') }), h('p', { class: 'muted', text: t('code_intro', { email: prefillEmail }) }),
      h('div', { class: 'ltr' }, code), h('div', { style: 'margin-top:1rem' }, verBtn),
      h('p', null, h('button', { class: 'btn ghost small', type: 'button', onclick: function () { showCode(prefillEmail, false); }, text: t('change_email') })));
    box.appendChild(isCode ? f2 : f1);
    SV.clear(SV.$('main')).appendChild(box);
    (isCode ? code : email).focus();
  }

  // forced after the first code sign-in (or a reset): choose a password
  function showSetPassword(user) {
    chrome();
    var pw = h('input', { type: 'password', id: 'newpw', autocomplete: 'new-password', dir: 'ltr' });
    var pw2 = h('input', { type: 'password', id: 'newpw2', autocomplete: 'new-password', dir: 'ltr' });
    var btn = h('button', { class: 'btn', type: 'submit', text: t('set_pw_save') });
    var form = h('form', { class: 'card login', novalidate: true, onsubmit: SV.run(btn, function () {
      if (pw.value.length < 8) { SV.toast(t('pw_short')); return Promise.resolve(); }
      if (pw.value !== pw2.value) { SV.toast(t('pw_mismatch')); return Promise.resolve(); }
      return SV.ok(sb.auth.updateUser({ password: pw.value, data: { has_password: true } })).then(function () { SV.toast(t('pw_saved')); return boot(); });
    }) },
      h('h1', { text: t('set_pw_title') }), h('p', { class: 'muted', text: t('set_pw_intro', { email: user.email }) }),
      SV.field(t('password'), pw, t('pw_hint')), SV.field(t('password_confirm'), pw2),
      h('div', { style: 'margin-top:1rem' }, btn),
      h('p', null, h('button', { class: 'btn ghost small', type: 'button', text: t('sign_out'), onclick: function () { sb.auth.signOut().then(function () { boot(); }); } })));
    SV.clear(SV.$('main')).appendChild(form);
    pw.focus();
  }

  // ---- routing ----
  function parse() {
    var p = (location.hash || '#/').replace(/^#\/?/, '').split('/').filter(Boolean);
    return p;
  }
  SV.go = function (hash) { if (location.hash === hash) route(); else location.hash = hash; };

  function route() {
    var p0 = parse(), pub = p0[0] === 'request';
    if (!SV.user) {
      if (pub) { SV._pub = true; chrome(); var tk = ++SV.nav; SV.views.request({ tok: tk, set: function (n) { if (SV.nav === tk) { SV.clear(SV.$('main')).appendChild(n); window.scrollTo(0, 0); } }, live: function () { return SV.nav === tk; } }); }
      else if (SV._pub) { SV._pub = false; boot(); }
      return;
    }
    chrome();
    var p = parse(), tok = ++SV.nav, main = SV.$('main');
    var ctx = { tok: tok, set: function (node) { if (SV.nav === tok) { SV.clear(main).appendChild(node); window.scrollTo(0, 0); } }, live: function () { return SV.nav === tok; } };
    SV.clear(main).appendChild(h('p', { class: 'muted center', style: 'margin-top:3rem', text: '…' }));
    var v;
    if (p[0] === 'p' && p[1] && p[2] === 'as' && p[3] && SV.isOwner()) v = SV.views.viewAs(ctx, p[1], p[3]);
    else if (p[0] === 'p' && p[1] && p[2] === 'preview' && SV.isStaff()) v = SV.views.preview(ctx, p[1]);
    else if (p[0] === 'p' && p[1] && SV.isStaff()) v = SV.views.project(ctx, p[1], p[2] || 'overview');
    else if (p[0] === 'new' && SV.isOwner()) v = SV.views.newProject(ctx);
    else if (p[0] === 'team' && SV.isOwner()) v = SV.views.team(ctx);
    else if (p[0] === 'pool' && SV.isOwner()) v = SV.views.pool(ctx);
    else if (p[0] === 'm' && p[1]) v = SV.views.member(ctx, p[1]);
    else if (p[0] === 'join' && p[1]) v = SV.views.join(ctx, p[1]);
    else if (p[0] === 'register' && !SV.isStaff()) v = SV.views.register(ctx);
    else if (p[0] === 'start' && !SV.isStaff()) v = SV.views.start(ctx);
    else if (p[0] === 'request') v = SV.views.request(ctx);
    else if (p[0] === 'requests' && SV.isOwner()) v = SV.views.requests(ctx);
    else if (p[0] === 'guide') v = SV.views.guide(ctx);
    else if (p[0] === 'selftest') v = SV.views.selftest(ctx);
    else if (p[0] === 'staffing') v = SV.isOwner() ? SV.views.staffing(ctx) : null;
    else if (p[0] === 'capacity') v = SV.isOwner() ? SV.views.capacityAll(ctx) : (SV.isStaff() ? null : SV.views.capacity(ctx));
    else v = home(ctx);
    Promise.resolve(v).catch(function (e) {
      console.error(e);
      ctx.set(h('div', { class: 'card' }, SV.msg('bad', SV.errText(e)), h('a', { href: '#/', text: t('nav_home') })));
    });
  }
  window.addEventListener('hashchange', route);


  // ---- join by link ----
  SV.views.join = function (ctx, token) {
    ctx.set(h('div', { class: 'card' }, h('p', { class: 'muted', text: t('joining') })));
    return SV.ok(sb.rpc('join_project', { p_token: token })).then(function (mid) {
      return SV.ok(sb.from('project_members').select('id,role').eq('id', mid).maybeSingle()).then(function (m) {
        SV.go(m && m.role === 'participant' ? '#/m/' + mid : '#/');
      });
    }).catch(function (e) {
      var m = String((e && e.message) || ''), key = /join_full/.test(m) ? 'join_full' : /join_invalid/.test(m) ? 'join_invalid' : null;
      ctx.set(h('div', { class: 'card' }, SV.msg('bad', key ? t(key) : SV.errText(e)), h('a', { href: '#/', text: t('nav_home') })));
    });
  };

  // ---- language registration (everyone who is not staff) ----
  SV.views.register = function (ctx) {
    return SV.ok(sb.rpc('register_mine')).then(function (mine) {
      var last = mine && mine[0] ? mine[0].data || {} : {};
      draw({ name: last.name, gender: last.gender, age: last.age, country: last.country, phone: last.phone }, mine || []);
    });
    function draw(d, mine) {
      var inp = {};
      function txt(k, type) { inp[k] = h('input', { type: type || 'text', id: 'su_' + k, value: d[k] == null ? '' : String(d[k]), maxlength: '80' }); return inp[k]; }
      inp.gender = h('select', { id: 'su_gender' }, [h('option', { value: '', text: '—' }), h('option', { value: 'male', text: t('su_male') }), h('option', { value: 'female', text: t('su_female') })]);
      inp.gender.value = d.gender || '';
      var done = {}; mine.forEach(function (r) { done[r.grp] = 1; });
      var ar = SV.lang === 'ar';
      var groups = SV.LANGS.map(function (l) {
        var os = l.d.map(function (x) { return h('option', { value: l.k + '|' + x[0], text: (ar ? l.ar : l.en) + ' \u2013 ' + (ar ? x[1] : x[0]) + (done[l.k + ' (' + x[0] + ')'] ? ' \u2713' : '') }); });
        os.push(h('option', { value: l.k + '|__other', text: (ar ? l.ar : l.en) + ' \u2013 ' + t('su_dialect_any') }));
        return h('optgroup', { label: ar ? l.ar : l.en }, os);
      });
      groups.push(h('optgroup', { label: t('su_lang_new') }, [h('option', { value: '__new', text: t('su_lang_new') })]));
      var lang = h('select', { id: 'su_lang' }, groups);
      var langNew = h('input', { id: 'su_langnew', maxlength: '60', placeholder: t('su_lang_name') });
      var dTxt = h('input', { id: 'su_dialect', maxlength: '80', placeholder: t('su_dialect_type') });
      function sync() { langNew.hidden = lang.value !== '__new'; dTxt.hidden = !(lang.value === '__new' || /\|__other$/.test(lang.value)); }
      lang.addEventListener('change', sync); sync();
      var consent = h('input', { type: 'checkbox', id: 'su_consent' });
      var btn = h('button', { class: 'btn', type: 'button', id: 'su_send', text: t('su_send') });
      var msg = h('div');
      btn.addEventListener('click', SV.run(btn, function () {
        SV.clear(msg);
        var data = {}, lk, dia;
        ['name', 'phone', 'gender', 'age', 'country'].forEach(function (k) { var v = String(inp[k].value || '').trim(); if (v) data[k] = v; });
        if (lang.value === '__new') { lk = langNew.value.trim(); dia = dTxt.value.trim(); }
        else { var pr = lang.value.split('|'); lk = pr[0]; dia = pr[1] === '__other' ? dTxt.value.trim() : pr[1]; }
        var grp = lk && dia ? lk + ' (' + dia + ')' : '';
        data.language = lk; data.dialect = dia;
        if (!grp || !data.name || !data.gender || !data.age || !data.country || !data.phone) { msg.appendChild(SV.msg('bad', t('empty'))); return; }
        if (!consent.checked) { msg.appendChild(SV.msg('bad', t('su_consent'))); return; }
        return SV.ok(sb.rpc('register_save', { p_group: grp, p_data: data })).then(function () {
          mine = mine.filter(function (r) { return r.grp !== grp; }); mine.unshift({ grp: grp, data: data });
          ctx.set(h('div', { class: 'card' }, h('h1', { text: t('su_thanks_title') }), h('p', { text: t('su_thanks_body') }),
            h('div', { class: 'row', style: 'margin-top:.8rem' },
              h('button', { class: 'btn ghost', type: 'button', id: 'su_more', text: t('su_more'), onclick: function () { draw({ name: data.name, gender: data.gender, age: data.age, country: data.country, phone: data.phone }, mine); } }),
              h('a', { class: 'btn', href: '#/', id: 'su_home', text: t('nav_home') }))));
        });
      }));
      ctx.set(h('div', { class: 'card login' }, h('h1', { text: t('su_title') }), h('p', { class: 'muted', text: t('su_intro') }),
        SV.field(t('su_lang'), lang), langNew, dTxt, SV.field(t('su_name'), txt('name')), SV.field(t('su_gender'), inp.gender), SV.field(t('su_age'), txt('age', 'number')),
        SV.field(t('su_country'), txt('country')), SV.field(t('su_phone'), txt('phone', 'tel')),
        h('label', { class: 'chk' }, consent, h('span', { text: t('su_consent') })), msg,
        h('div', { class: 'row', style: 'margin-top:.8rem' }, btn, mine.length ? h('a', { class: 'btn ghost', href: '#/', text: t('nav_home') }) : null)));
    }
  };

  // ---- first screen for a new account: speaker or team leader / vendor ----
  SV.views.start = function (ctx) {
    ctx.set(h('div', { class: 'card login' }, h('h1', { text: t('start_title') }), h('p', { class: 'muted', text: t('start_hint') }),
      h('div', { class: 'row', style: 'margin-top:.8rem' },
        h('a', { class: 'btn', id: 'choose_person', href: '#/register', text: t('start_person') }),
        h('a', { class: 'btn ghost', id: 'choose_vendor', href: '#/capacity', text: t('start_vendor') }))));
    return Promise.resolve();
  };

  // ---- speaker guide ----
  SV.views.guide = function (ctx) {
    var steps = ['gd_s1', 'gd_s2', 'gd_s3', 'gd_s4', 'gd_s5', 'gd_s6', 'gd_s7', 'gd_s8'], fails = ['gd_f1', 'gd_f2', 'gd_f3'];
    ctx.set(h('div', { id: 'guide' },
      h('h1', { text: t('gd_title') }), h('p', { class: 'muted', text: t('gd_intro') }),
      h('div', { class: 'card' }, h('video', { id: 'gd_video', controls: '', playsinline: '', preload: 'metadata', src: 'media/guide-' + (SV.lang === 'ar' ? 'ar' : 'en') + '.mp4', style: 'width:100%;max-height:70vh;border-radius:8px;background:#000' })),
      h('div', { class: 'card' }, h('h2', { text: t('gd_h1') }), h('p', { text: t('gd_p1') })),
      h('div', { class: 'card' }, h('h2', { text: t('gd_h2') }), h('ol', null, steps.map(function (k) { return h('li', { style: 'margin:.5rem 0', text: t(k) }); }))),
      h('div', { class: 'card' }, h('h2', { text: t('gd_h3') }), h('ul', null, fails.map(function (k) { return h('li', { style: 'margin:.4rem 0', text: t(k) }); }))),
      h('div', { class: 'card' }, h('h2', { text: t('gd_h4') }), h('p', { text: t('gd_p4') }), h('a', { href: 'https://sayvoi.com/data-handling/', target: '_blank', rel: 'noopener', text: t('gd_data_link') })),
      h('a', { class: 'btn ghost', href: '#/', text: t('gd_back') })));
    return Promise.resolve();
  };

  // ---- team leader / vendor: how many speakers they can supply ----
  SV.views.capacity = function (ctx) {
    function load() {
      return SV.ok(sb.rpc('vendor_mine')).then(function (v) { if (!v) askName(); else draw(v); });
    }
    function askName() {
      var nm = h('input', { id: 'cap_team', maxlength: '80' }), ph = h('input', { id: 'cap_phone', type: 'tel', maxlength: '30' }), msg = h('div'), btn = h('button', { class: 'btn', type: 'button', id: 'cap_team_save', text: t('cap_team_save') });
      btn.addEventListener('click', SV.run(btn, function () {
        SV.clear(msg); if (!nm.value.trim() || ph.value.trim().length < 5) { msg.appendChild(SV.msg('bad', t('empty'))); return; }
        return SV.ok(sb.rpc('vendor_register', { p_name: nm.value.trim(), p_phone: ph.value.trim() })).then(load);
      }));
      ctx.set(h('div', { class: 'card login' }, h('h1', { text: t('cap_title') }), h('p', { class: 'muted', text: t('cap_intro') }), SV.field(t('cap_team'), nm), SV.field(t('su_phone'), ph), msg, h('div', { class: 'row', style: 'margin-top:.8rem' }, btn)));
    }
    function draw(v) {
      var done = {}; v.rows.forEach(function (r) { done[r.grp] = 1; });
      var pick = SV.langPicker(done);
      var num = h('input', { type: 'number', id: 'cap_count', min: '0', max: '100000' });
      var lead = h('select', { id: 'cap_lead' }, SV.LEADS.map(function (x) { return h('option', { value: x, text: SV.leadLabel(x) }); }));
      var note = h('input', { id: 'cap_note', maxlength: '300' }), msg = h('div');
      var btn = h('button', { class: 'btn', type: 'button', id: 'cap_save', text: t('cap_save') });
      btn.addEventListener('click', SV.run(btn, function () {
        SV.clear(msg); var pv = pick.value(), n = parseInt(num.value, 10);
        if (!pv.grp || isNaN(n) || n < 0) { msg.appendChild(SV.msg('bad', t('empty'))); return; }
        return SV.ok(sb.rpc('vendor_save', { p_group: pv.grp, p_available: n, p_lead: lead.value, p_note: note.value.trim() || null })).then(load);
      }));
      var rows = v.rows.map(function (r) {
        var rm = h('button', { class: 'btn ghost small', type: 'button', text: t('cap_remove') });
        rm.addEventListener('click', SV.run(rm, function () { return SV.ok(sb.rpc('vendor_remove', { p_group: r.grp })).then(load); }));
        return [SV.groupLabel(r.grp), String(r.available), SV.leadLabel(r.lead), r.note || '', rm];
      });
      ctx.set(h('div', null, h('h1', { text: t('cap_title') + ' \u2013 ' + v.name }), h('p', { class: 'muted', text: t('cap_intro') }),
        h('div', { class: 'card' }, h('h3', { text: t('cap_mine') }), rows.length ? SV.table([t('su_lang_col'), t('cap_count'), t('cap_lead'), t('cap_note'), ''], rows) : h('p', { class: 'muted', text: t('cap_none') })),
        h('div', { class: 'card' }, SV.field(t('su_lang'), pick.sel), pick.langNew, pick.dTxt, SV.field(t('cap_count'), num), SV.field(t('cap_lead'), lead), SV.field(t('cap_note'), note), msg, h('div', { class: 'row', style: 'margin-top:.8rem' }, btn)),
        h('p', null, h('a', { href: '#/', text: t('nav_home') }))));
    }
    return load();
  };

  // ---- home ----
  function home(ctx) {
    var wrap = h('div');
    var staff = SV.isStaff();
    var jobs = [];
    if (SV.isOwner()) {
      var sumBox = h('div', { class: 'grid', id: 'ownersum', style: 'grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-bottom:1rem' });
      wrap.appendChild(sumBox);
      function sumCard(href, n, label) { return h('a', { href: href, class: 'card', style: 'text-decoration:none;color:inherit;margin:0' }, h('div', { style: 'font-size:1.8rem;font-weight:700', text: String(n) }), h('div', { class: 'muted small', text: label })); }
      jobs.push(Promise.all([SV.ok(sb.rpc('pool_groups')).catch(function () { return []; }), SV.ok(sb.rpc('vendor_capacity_all')).catch(function () { return []; }), SV.ok(sb.rpc('platform_counts')).catch(function () { return null; })]).then(function (r) {
        var g = r[0] || [], v = r[1] || [], c = r[2], cap = 0, seen = {};
        v.forEach(function (x) { seen[x.email || x.name] = 1; cap += x.available; });
        sumBox.appendChild(sumCard('#/pool', c ? c.speakers : g.reduce(function (n, x) { return n + x.n; }, 0), t('sum_freelancers')));
        sumBox.appendChild(sumCard('#/capacity', c ? c.vendors : Object.keys(seen).length, t('sum_vendors_reg')));
        sumBox.appendChild(sumCard('#/pool', g.length, t('sum_langs')));
        SV.ok(sb.rpc('owner_requests_count')).then(function (n) { if (n) sumBox.insertBefore(sumCard('#/requests', n, t('rq_new_n')), sumBox.firstChild); }).catch(function () { /* optional */ });
        sumBox.appendChild(sumCard('#/capacity', cap, t('sum_capacity')));
      }));
    }
    if (staff) {
      jobs.push(SV.ok(sb.from('projects').select('*').order('created_at', { ascending: false })).then(function (list) {
        var head = h('div', { class: 'row between' }, h('h1', { text: t('projects') }),
          SV.isOwner() ? h('a', { class: 'btn', href: '#/new', text: t('new_project') }) : null);
        wrap.appendChild(head);
        if (!list.length) wrap.appendChild(h('p', { class: 'muted', text: t('no_projects') }));
        var grid = h('div', { class: 'grid', style: 'grid-template-columns:repeat(auto-fill,minmax(260px,1fr))' });
        list.forEach(function (p) {
          var stats = h('div', { class: 'muted small', text: '…' });
          SV.ok(sb.rpc('project_summary', { p_project: p.id })).then(function (s) {
            stats.textContent = t('sum_line', { a: s.signed, b: s.participants, c: s.accepted, d: s.recordings });
          }).catch(function () { stats.textContent = ''; });
          grid.appendChild(h('a', { href: '#/p/' + p.id, class: 'card', style: 'text-decoration:none;color:inherit;margin:0' },
            h('div', { class: 'row between' }, h('b', { text: p.name }), SV.statusChip(p.status)),
            h('div', { class: 'muted small', text: [p.language, p.dialect].filter(Boolean).join(' · ') }), stats));
        });
        wrap.appendChild(grid);
      }));
    }
    var mem = SV.ok(sb.from('project_members').select('*').eq('user_id', SV.user.id)).then(function (rows) {
      if (!rows.length) return;
      var ids = rows.map(function (r) { return r.project_id; });
      return SV.ok(sb.from('projects').select('id,name,status,language,dialect').in('id', ids)).then(function (ps) {
        var byId = {}; ps.forEach(function (p) { byId[p.id] = p; });
        wrap.appendChild(h('h2', { text: t('my_projects') }));
        rows.forEach(function (m) {
          var p = byId[m.project_id]; if (!p) return;
          wrap.appendChild(h('a', { href: '#/m/' + m.id, class: 'card', style: 'display:block;text-decoration:none;color:inherit' },
            h('div', { class: 'row between' }, h('b', { text: p.name }), h('span', null, SV.chip('', t('role_' + m.role)), ' ', SV.statusChip(p.status))),
            m.code ? h('div', { class: 'muted small ltr', text: m.code }) : null));
        });
        wrap._hasMem = true;
      });
    });
    jobs.push(mem);
    var mineP = staff ? Promise.resolve([]) : SV.ok(sb.rpc('register_mine')).catch(function () { return null; });
    var vendP = staff ? Promise.resolve(null) : SV.ok(sb.rpc('vendor_mine')).catch(function () { return null; });
    return Promise.all(jobs.concat([mineP, vendP])).then(function (res) {
      var mine = res[res.length - 2], vend = res[res.length - 1];
      if (!staff) {
        if (mine && !mine.length && !wrap._hasMem && !vend) { SV.go('#/start'); return; }
        {
          wrap.insertBefore(h('div', { class: 'card', id: 'startcard' }, h('h2', { text: t('gd_card_title') }), h('p', { class: 'muted', text: t('gd_card_p') }),
            wrap._hasMem ? null : h('p', { id: 'gd_none', text: t('gd_none') }), h('a', { class: 'btn', id: 'gd_open', href: '#/guide', text: t('gd_card_btn') })), wrap.firstChild);
        }
        if (vend) wrap.appendChild(h('div', { class: 'card', id: 'mycap' }, h('h2', { text: t('cap_card') + ' \u2013 ' + vend.name }), h('a', { class: 'btn ghost small', href: '#/capacity', text: t('cap_title') })));
        if (mine && mine.length) {
          wrap.appendChild(h('div', { class: 'card', id: 'mylangs' }, h('h2', { text: t('reg_mine') }),
            h('ul', null, mine.map(function (r) { return h('li', { text: SV.groupLabel(r.grp) }); })),
            h('a', { class: 'btn ghost small', href: '#/register', text: t('su_more') })));
        }
        if (!wrap._hasMem && !vend) {
          wrap.appendChild(h('div', { class: 'card' }, mine && mine.length ? h('p', { text: t('su_thanks_body') }) : h('div', null, h('h1', { text: t('nothing_title') }), h('p', { text: t('nothing_body', { email: SV.user.email }) }))));
        }
      }
      ctx.set(wrap);
    });
  }

  // ---- start ----
  function boot() {
    return sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) { SV.user = null; SV.profile = null; SV.started = true; if (parse()[0] === 'request') route(); else showLogin(); return; }
      if (!(s.user.user_metadata && s.user.user_metadata.has_password)) { SV.user = null; SV.profile = null; SV.started = true; showSetPassword(s.user); return; }
      SV.user = s.user;
      return sb.from('profiles').select('*').eq('id', s.user.id).maybeSingle().then(function (pr) {
        SV.profile = pr.data || null; SV.started = true; chrome(); route();
      });
    }).catch(function (e) {
      console.error(e);
      SV.clear(SV.$('main')).appendChild(h('div', { class: 'card login' }, SV.msg('bad', SV.errText(e))));
    });
  }

  var saved = null;
  try { saved = localStorage.getItem('sv_lang'); } catch (e) { /* ignore */ }
  SV.setLang(saved || ((navigator.language || '').slice(0, 2) === 'ar' ? 'ar' : 'en'));
  boot();
})();
