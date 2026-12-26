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
    if (SV.isOwner()) { items.push(['#/pool', t('nav_pool')]); items.push(['#/team', t('nav_team')]); }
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
          h('button', { class: 'btn ghost', id: 'forgotpw', type: 'button', text: t('forgot_pw'), onclick: function () { showLogin(email.value.trim().toLowerCase(), 'otp'); } }))));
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
    if (!SV.user) return;
    chrome();
    var p = parse(), tok = ++SV.nav, main = SV.$('main');
    var ctx = { tok: tok, set: function (node) { if (SV.nav === tok) { SV.clear(main).appendChild(node); window.scrollTo(0, 0); } }, live: function () { return SV.nav === tok; } };
    SV.clear(main).appendChild(h('p', { class: 'muted center', style: 'margin-top:3rem', text: '…' }));
    var v;
    if (p[0] === 'p' && p[1] && SV.isStaff()) v = SV.views.project(ctx, p[1], p[2] || 'overview');
    else if (p[0] === 'new' && SV.isOwner()) v = SV.views.newProject(ctx);
    else if (p[0] === 'team' && SV.isOwner()) v = SV.views.team(ctx);
    else if (p[0] === 'pool' && SV.isOwner()) v = SV.views.pool(ctx);
    else if (p[0] === 'm' && p[1]) v = SV.views.member(ctx, p[1]);
    else if (p[0] === 'join' && p[1]) v = SV.views.join(ctx, p[1]);
    else if (p[0] === 'signup' && p[1]) v = SV.views.signup(ctx, p[1]);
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

  // ---- public sign-up link (pool) ----
  SV.views.signup = function (ctx, token) {
    return SV.ok(sb.rpc('signup_info', { p_token: token })).then(function (info) {
      var d = info.data || {}, inp = {};
      function txt(k, type) { inp[k] = h('input', { type: type || 'text', id: 'su_' + k, value: d[k] == null ? '' : String(d[k]), maxlength: '80' }); return inp[k]; }
      inp.gender = h('select', { id: 'su_gender' }, [h('option', { value: '', text: '—' }), h('option', { value: 'male', text: t('su_male') }), h('option', { value: 'female', text: t('su_female') })]);
      inp.gender.value = d.gender || '';
      var consent = h('input', { type: 'checkbox', id: 'su_consent' });
      var btn = h('button', { class: 'btn', type: 'button', id: 'su_send', text: t('su_send') });
      var msg = h('div');
      btn.addEventListener('click', SV.run(btn, function () {
        SV.clear(msg);
        var data = {};
        ['name', 'phone', 'gender', 'age', 'country', 'dialect'].forEach(function (k) { var v = String(inp[k].value || '').trim(); if (v) data[k] = v; });
        if (!data.name || !data.gender || !data.age || !data.country || !data.dialect) { msg.appendChild(SV.msg('bad', t('empty'))); return; }
        if (!consent.checked) { msg.appendChild(SV.msg('bad', t('su_consent'))); return; }
        return SV.ok(sb.rpc('signup_save', { p_token: token, p_data: data })).then(function () {
          ctx.set(h('div', { class: 'card' }, h('h1', { text: t('su_thanks_title') }), h('p', { text: t('su_thanks_body') })));
        });
      }));
      ctx.set(h('div', { class: 'card login' }, h('h1', { text: t('su_title') }), h('p', { class: 'muted', text: t('su_intro') }),
        SV.field(t('su_name'), txt('name')), SV.field(t('su_gender'), inp.gender), SV.field(t('su_age'), txt('age', 'number')),
        SV.field(t('su_country'), txt('country')), SV.field(t('su_dialect'), txt('dialect')), SV.field(t('su_phone'), txt('phone', 'tel')),
        h('label', { class: 'chk' }, consent, h('span', { text: t('su_consent') })), msg, h('div', { class: 'row', style: 'margin-top:.8rem' }, btn)));
    }).catch(function (e) {
      var key = /signup_invalid/.test(String((e && e.message) || '')) ? 'signup_invalid' : null;
      ctx.set(h('div', { class: 'card' }, SV.msg('bad', key ? t(key) : SV.errText(e)), h('a', { href: '#/', text: t('nav_home') })));
    });
  };

  // ---- home ----
  function home(ctx) {
    var wrap = h('div');
    var staff = SV.isStaff();
    var jobs = [];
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
    return Promise.all(jobs).then(function () {
      if (!staff && !wrap._hasMem) {
        wrap.appendChild(h('div', { class: 'card' }, h('h1', { text: t('nothing_title') }), h('p', { text: t('nothing_body', { email: SV.user.email }) })));
      }
      ctx.set(wrap);
    });
  }

  // ---- start ----
  function boot() {
    return sb.auth.getSession().then(function (r) {
      var s = r.data && r.data.session;
      if (!s) { SV.user = null; SV.profile = null; showLogin(); SV.started = true; return; }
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
