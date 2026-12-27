/* Shared helpers: DOM builder, errors, CSV, zip, toast, formatting */
(function () {
  var SV = window.SV = window.SV || {};

  // ---- tiny DOM builder (never uses innerHTML, so data cannot inject markup) ----
  SV.h = function (tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked' || k === 'disabled' || k === 'selected' || k === 'hidden' || k === 'required') { if (v) el[k] = true; }
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (var i = 2; i < arguments.length; i++) add(el, arguments[i]);
    return el;
  };
  function add(el, c) {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { add(el, x); }); return; }
    el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
  }
  SV.clear = function (el) { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  SV.$ = function (id) { return document.getElementById(id); };

  // ---- messages ----
  var toastTimer;
  SV.toast = function (msg) {
    var el = SV.$('toast'); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  };
  SV.errText = function (e) {
    var m = (e && (e.message || e.error_description || e.msg)) || String(e);
    if (/row-level security|not allowed|permission denied/i.test(m)) return SV.t('err_denied');
    if (/duplicate key|already exists/i.test(m)) return SV.t('err_duplicate');
    if (/rate limit|too many|over_email_send_rate_limit|email rate/i.test(m)) return SV.t('err_rate');
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return SV.t('err_network');
    return m;
  };
  SV.msg = function (kind, text) { return SV.h('div', { class: 'msg ' + (kind || ''), role: kind === 'bad' ? 'alert' : null, text: text }); };

  // Run an async action from a button: disable it, report errors.
  SV.run = function (btn, fn) {
    return function (ev) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (btn && btn.disabled) return;
      if (btn) btn.disabled = true;
      Promise.resolve().then(fn).catch(function (e) { console.error(e); SV.toast(SV.errText(e)); })
        .then(function () { if (btn) btn.disabled = false; });
    };
  };

  // Supabase result helper: returns data or throws.
  SV.ok = function (p) {
    return Promise.resolve(p).then(function (r) { if (r.error) throw r.error; return r.data; });
  };

  // ---- formatting ----
  SV.fmtDate = function (s) {
    if (!s) return '';
    var d = new Date(s); if (isNaN(d)) return String(s);
    return d.toLocaleString(SV.lang === 'ar' ? 'ar-EG-u-nu-latn' : undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };
  SV.fmtSec = function (ms) { return ms == null ? '' : (ms / 1000).toFixed(1) + 's'; };
  SV.pct = function (a, b) { return b ? Math.round(100 * a / b) : 0; };
  SV.bar = function (a, b) { return SV.h('div', { class: 'bar', title: a + ' / ' + b }, SV.h('i', { style: 'width:' + SV.pct(a, b) + '%' })); };
  SV.chip = function (kind, text) { return SV.h('span', { class: 'chip ' + (kind || ''), text: text }); };
  SV.statusChip = function (s) {
    var kind = s === 'accepted' || s === 'active' || s === 'approved' ? 'ok' : s === 'rejected' ? 'bad' : s === 'submitted' ? 'warn' : '';
    return SV.chip(kind, SV.t('st_' + s));
  };
  SV.stat = function (n, label) { return SV.h('div', { class: 'stat' }, SV.h('b', { text: String(n == null ? 0 : n) }), SV.h('span', { text: label })); };

  // Fixed language list for sign-up. Stored values are the English names; labels follow the page language.
  SV.LANGS = [
    { k: 'Arabic', en: 'Arabic', ar: 'عربي', d: [['Modern Standard Arabic', 'فصحى'], ['Egyptian', 'مصري'], ['Saudi', 'سعودي'], ['Emirati', 'إماراتي'], ['Kuwaiti', 'كويتي'], ['Qatari', 'قطري'], ['Bahraini', 'بحريني'], ['Omani', 'عماني'], ['Yemeni', 'يمني'], ['Iraqi', 'عراقي'], ['Syrian', 'سوري'], ['Lebanese', 'لبناني'], ['Jordanian', 'أردني'], ['Palestinian', 'فلسطيني'], ['Sudanese', 'سوداني'], ['Libyan', 'ليبي'], ['Tunisian', 'تونسي'], ['Algerian', 'جزائري'], ['Moroccan', 'مغربي'], ['Mauritanian', 'موريتاني']] },
    { k: 'English', en: 'English', ar: 'إنجليزي', d: [['American', 'أمريكي'], ['British', 'بريطاني'], ['Australian', 'أسترالي'], ['Canadian', 'كندي'], ['Irish', 'أيرلندي'], ['Indian', 'هندي'], ['South African', 'جنوب أفريقي']] },
    { k: 'French', en: 'French', ar: 'فرنسي', d: [['France', 'فرنسا'], ['Canada (Quebec)', 'كندا (كيبيك)'], ['Belgium', 'بلجيكا'], ['Switzerland', 'سويسرا'], ['North Africa', 'شمال أفريقيا'], ['West Africa', 'غرب أفريقيا']] },
    { k: 'German', en: 'German', ar: 'ألماني', d: [['Germany', 'ألمانيا'], ['Austria', 'النمسا'], ['Switzerland', 'سويسرا']] },
    { k: 'Italian', en: 'Italian', ar: 'إيطالي', d: [['Italy', 'إيطاليا'], ['Switzerland', 'سويسرا']] },
    { k: 'Greek', en: 'Greek', ar: 'يوناني', d: [['Greece', 'اليونان'], ['Cyprus', 'قبرص']] },
    { k: 'Dutch', en: 'Dutch', ar: 'هولندي', d: [['Netherlands', 'هولندا'], ['Belgium (Flemish)', 'بلجيكا (فلمنكي)']] },
    { k: 'Spanish', en: 'Spanish', ar: 'إسباني', d: [['Spain', 'إسبانيا'], ['Mexico', 'المكسيك'], ['Argentina', 'الأرجنتين'], ['Colombia', 'كولومبيا'], ['Chile', 'تشيلي'], ['Peru', 'بيرو'], ['Caribbean', 'الكاريبي'], ['United States (Latino)', 'أمريكا (لاتيني)']] },
    { k: 'Indonesian', en: 'Indonesian', ar: 'إندونيسي', d: [['Indonesia', 'إندونيسيا']] },
    { k: 'Japanese', en: 'Japanese', ar: 'ياباني', d: [['Standard (Tokyo)', 'قياسي (طوكيو)'], ['Kansai', 'كانساي']] },
    { k: 'Chinese', en: 'Chinese', ar: 'صيني', d: [['Mandarin (Mainland China)', 'ماندرين (الصين)'], ['Mandarin (Taiwan)', 'ماندرين (تايوان)'], ['Mandarin (Singapore)', 'ماندرين (سنغافورة)'], ['Cantonese', 'كانتوني'], ['Hokkien', 'هوكين']] },
    { k: 'Portuguese', en: 'Portuguese', ar: 'برتغالي', d: [['Brazil', 'البرازيل'], ['Portugal', 'البرتغال'], ['Angola', 'أنغولا'], ['Mozambique', 'موزمبيق']] },
    { k: 'Persian', en: 'Persian', ar: 'فارسي', d: [['Iran (Farsi)', 'إيران (فارسي)'], ['Afghanistan (Dari)', 'أفغانستان (دري)']] },
    { k: 'Hebrew', en: 'Hebrew', ar: 'عبري', d: [['Israel', 'إسرائيل']] },
    { k: 'Turkish', en: 'Turkish', ar: 'تركي', d: [['Turkey', 'تركيا'], ['Cyprus', 'قبرص']] },
    { k: 'Slovenian', en: 'Slovenian', ar: 'سلوفيني', d: [['Slovenia', 'سلوفينيا']] },
    { k: 'Malay', en: 'Malay', ar: 'ماليزي', d: [['Malaysia', 'ماليزيا'], ['Brunei', 'بروناي'], ['Singapore', 'سنغافورة']] },
    { k: 'Ukrainian', en: 'Ukrainian', ar: 'أوكراني', d: [['Ukraine', 'أوكرانيا']] },
    { k: 'Russian', en: 'Russian', ar: 'روسي', d: [['Russia', 'روسيا'], ['Ukraine', 'أوكرانيا'], ['Kazakhstan', 'كازاخستان'], ['Belarus', 'بيلاروسيا']] },
    { k: 'Vietnamese', en: 'Vietnamese', ar: 'فيتنامي', d: [['Northern (Hanoi)', 'الشمال (هانوي)'], ['Central (Hue)', 'الوسط (هوي)'], ['Southern (Saigon)', 'الجنوب (سايغون)']] },
    { k: 'Kazakh', en: 'Kazakh', ar: 'كازاخستاني', d: [['Kazakhstan', 'كازاخستان']] },
    { k: 'Korean', en: 'Korean', ar: 'كوري', d: [['South Korea', 'كوريا الجنوبية']] },
    { k: 'Hindi', en: 'Hindi', ar: 'هندي', d: [['Delhi / North', 'دلهي / الشمال'], ['Mumbai / West', 'مومباي / الغرب'], ['Bihar / Uttar Pradesh (East)', 'بيهار / أوتار براديش (الشرق)'], ['South Indian accent', 'لكنة جنوب الهند'], ['Fiji / Mauritius', 'فيجي / موريشيوس']] },
    { k: 'Urdu', en: 'Urdu', ar: 'أردي', d: [['Pakistan', 'باكستان'], ['India', 'الهند']] },
    { k: 'Bengali', en: 'Bengali', ar: 'بنغالي', d: [['Bangladesh', 'بنغلاديش'], ['India (West Bengal)', 'الهند (غرب البنغال)']] },
    { k: 'Polish', en: 'Polish', ar: 'بولندي', d: [['Poland', 'بولندا']] },
    { k: 'Romanian', en: 'Romanian', ar: 'روماني', d: [['Romania', 'رومانيا'], ['Moldova', 'مولدوفا']] },
    { k: 'Czech', en: 'Czech', ar: 'تشيكي', d: [['Czech Republic', 'التشيك']] },
    { k: 'Swedish', en: 'Swedish', ar: 'سويدي', d: [['Sweden', 'السويد'], ['Finland', 'فنلندا']] },
    { k: 'Thai', en: 'Thai', ar: 'تايلندي', d: [['Central Thai', 'التايلندية الوسطى']] },
    { k: 'Filipino', en: 'Filipino', ar: 'فلبيني', d: [['Tagalog (Manila)', 'تاغالوغ (مانيلا)'], ['Tagalog (Southern Luzon)', 'تاغالوغ (جنوب لوزون)'], ['Cebuano (Visayas)', 'سيبوانو (فيسايا)'], ['Ilocano (Northern Luzon)', 'إيلوكانو (شمال لوزون)'], ['Hiligaynon (Western Visayas)', 'هيليغاينون (غرب فيسايا)']] },
    { k: 'Swahili', en: 'Swahili', ar: 'سواحيلي', d: [['Kenya', 'كينيا'], ['Tanzania', 'تنزانيا']] },
    { k: 'Bulgarian', en: 'Bulgarian', ar: 'بلغاري', d: [['Bulgaria', 'بلغاريا']] }
  ];
  SV.groupLabel = function (g) {
    var m = String(g).match(/^(.+) \((.+)\)$/); if (!m) return SV.langLabel(g);
    var e = SV.LANGS.filter(function (x) { return x.k === m[1]; })[0]; if (!e) return g;
    var dd = e.d.filter(function (x) { return x[0] === m[2]; })[0];
    return (SV.lang === 'ar' ? e.ar : e.en) + ' \u2013 ' + (dd ? (SV.lang === 'ar' ? dd[1] : dd[0]) : m[2]);
  };
  SV.langLabel = function (k) { var x = SV.LANGS.filter(function (l) { return l.k === k; })[0]; return x ? (SV.lang === 'ar' ? x.ar : x.en) : k; };
  SV.csvCell = function (v) { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  SV.downloadCsv = function (name, lines) {
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = SV.h('a', { href: URL.createObjectURL(blob), download: name }); document.body.appendChild(a); a.click(); document.body.removeChild(a);
  };
  SV.LEADS = ['now', '1-2', '3-7', '7+'];
  SV.leadLabel = function (v) { return SV.t({ now: 'lead_now', '1-2': 'lead_12', '3-7': 'lead_37', '7+': 'lead_7p' }[v] || 'lead_now'); };
  // language + dialect picker, shared by the vendor page. value() gives { lk, dia, grp }.
  SV.langPicker = function (done) {
    var ar = SV.lang === 'ar', h = SV.h, t = SV.t; done = done || {};
    var groups = SV.LANGS.map(function (l) {
      var os = l.d.map(function (x) { return h('option', { value: l.k + '|' + x[0], text: (ar ? l.ar : l.en) + ' \u2013 ' + (ar ? x[1] : x[0]) + (done[l.k + ' (' + x[0] + ')'] ? ' \u2713' : '') }); });
      os.push(h('option', { value: l.k + '|__other', text: (ar ? l.ar : l.en) + ' \u2013 ' + t('su_dialect_any') }));
      return h('optgroup', { label: ar ? l.ar : l.en }, os);
    });
    groups.push(h('optgroup', { label: t('su_lang_new') }, [h('option', { value: '__new', text: t('su_lang_new') })]));
    var sel = h('select', { id: 'su_lang' }, groups), langNew = h('input', { id: 'su_langnew', maxlength: '60', placeholder: t('su_lang_name') }), dTxt = h('input', { id: 'su_dialect', maxlength: '80', placeholder: t('su_dialect_type') });
    function sync() { langNew.hidden = sel.value !== '__new'; dTxt.hidden = !(sel.value === '__new' || /\|__other$/.test(sel.value)); }
    sel.addEventListener('change', sync); sync();
    return { sel: sel, langNew: langNew, dTxt: dTxt, value: function () {
      var lk, dia; if (sel.value === '__new') { lk = langNew.value.trim(); dia = dTxt.value.trim(); } else { var p = sel.value.split('|'); lk = p[0]; dia = p[1] === '__other' ? dTxt.value.trim() : p[1]; }
      return { lk: lk, dia: dia, grp: lk && dia ? lk + ' (' + dia + ')' : '' };
    } };
  };
  SV.table = function (head, rows) {
    return SV.h('div', { class: 'tablewrap' }, SV.h('table', null,
      SV.h('thead', null, SV.h('tr', null, head.map(function (x) { return SV.h('th', { text: x }); }))),
      SV.h('tbody', null, rows.map(function (r) { return SV.h('tr', null, r.map(function (c) { return SV.h('td', null, c); })); }))));
  };
  var fieldSeq = 0;
  SV.field = function (label, input, hint) {
    var lab = SV.h('label', null, label);
    if (input && /^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName)) { if (!input.id) input.id = 'fld' + (++fieldSeq); lab.setAttribute('for', input.id); }
    return SV.h('div', null, lab, input, hint ? SV.h('div', { class: 'muted small', text: hint }) : null);
  };
  // ---- reading speed per sentence (optional per project) ----
  SV.SPEEDS = ['slow', 'normal', 'fast'];
  SV.speedOn = function (p) { return !!(p && p.settings && p.settings.sentence_speed); };
  SV.speedOf = function (p, pos) {
    if (!SV.speedOn(p)) return '';
    var v = (p.settings.speeds || {})[String(pos)];
    return SV.SPEEDS.indexOf(v) >= 0 ? v : 'normal';
  };
  SV.speedWord = function (w) {
    w = String(w || '').trim().toLowerCase();
    var m = { slow: 'slow', normal: 'normal', fast: 'fast', 'بطيء': 'slow', 'عادي': 'normal', 'سريع': 'fast' };
    return m[w] || '';
  };
  SV.speedChip = function (p, pos, long) {
    var v = SV.speedOf(p, pos); if (!v) return null;
    return SV.chip(v === 'normal' ? '' : 'warn', SV.t((long ? 'speed_say_' : 'speed_') + v));
  };

  SV.slug = function (s) { return String(s == null ? '' : s).replace(/[^\w.\-\u0600-\u06FF]+/g, '_').replace(/^_+|_+$/g, ''); };

  // ---- file helpers ----
  SV.download = function (blob, name) {
    var a = document.createElement('a'), url = URL.createObjectURL(blob);
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 4000);
  };
  SV.readText = function (file) {
    return new Promise(function (res, rej) {
      var r = new FileReader(); r.onload = function () { res(String(r.result)); }; r.onerror = function () { rej(r.error); }; r.readAsText(file);
    });
  };

  // ---- CSV (UTF-8 with BOM so Excel shows Arabic correctly) ----
  function cell(v) {
    if (v == null) return '';
    var s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // stop spreadsheet formulas
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  SV.csv = function (cols, rows) {
    var lines = [cols.map(cell).join(',')];
    rows.forEach(function (r) { lines.push(r.map(cell).join(',')); });
    return new Blob(['\ufeff' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' });
  };

  // ---- ZIP writer (no compression; WAV does not compress well) ----
  var crcTable = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  SV.crc32 = function (u8) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  // files: [{name, data: Blob|Uint8Array|string}] -> Promise<Blob>
  SV.zip = function (files, onProgress) {
    var enc = new TextEncoder(), parts = [], central = [], offset = 0, now = new Date();
    var dtime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    var ddate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
    var seen = {};
    function toBytes(d) {
      if (typeof d === 'string') return Promise.resolve(enc.encode(d));
      if (d instanceof Uint8Array) return Promise.resolve(d);
      return d.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    }
    function next(i) {
      if (i >= files.length) {
        var csize = 0; central.forEach(function (c) { csize += c.length; });
        var end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
        end.setUint32(12, csize, true); end.setUint32(16, offset, true);
        return new Blob(parts.concat(central, [end.buffer]), { type: 'application/zip' });
      }
      var f = files[i], name = f.name;
      if (seen[name]) { var dot = name.lastIndexOf('.'); name = (dot > 0 ? name.slice(0, dot) : name) + '_' + (seen[name]++) + (dot > 0 ? name.slice(dot) : ''); }
      else seen[name] = 1;
      return toBytes(f.data).then(function (bytes) {
        var nb = enc.encode(name), crc = SV.crc32(bytes);
        var lh = new DataView(new ArrayBuffer(30));
        lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
        lh.setUint16(10, dtime, true); lh.setUint16(12, ddate, true);
        lh.setUint32(14, crc, true); lh.setUint32(18, bytes.length, true); lh.setUint32(22, bytes.length, true);
        lh.setUint16(26, nb.length, true);
        var ch = new DataView(new ArrayBuffer(46));
        ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
        ch.setUint16(12, dtime, true); ch.setUint16(14, ddate, true);
        ch.setUint32(16, crc, true); ch.setUint32(20, bytes.length, true); ch.setUint32(24, bytes.length, true);
        ch.setUint16(28, nb.length, true); ch.setUint32(42, offset, true);
        parts.push(lh.buffer, nb, bytes);
        var cd = new Uint8Array(46 + nb.length); cd.set(new Uint8Array(ch.buffer), 0); cd.set(nb, 46); central.push(cd);
        offset += 30 + nb.length + bytes.length;
        if (onProgress) onProgress(i + 1, files.length);
        return next(i + 1);
      });
    }
    return next(0);
  };

  // ---- parse a pasted list of emails ----
  SV.parseEmails = function (text) {
    var seen = {}, out = [], bad = [];
    String(text || '').split(/[\s,;]+/).forEach(function (x) {
      x = x.trim().toLowerCase(); if (!x) return;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)) { bad.push(x); return; }
      if (!seen[x]) { seen[x] = 1; out.push(x); }
    });
    return { emails: out, bad: bad };
  };

  // ---- apply the project's file naming rule ----
  SV.fileName = function (rule, vars) {
    var s = String(rule || '{code}_{position}').replace(/\{(\w+)\}/g, function (m, k) {
      return vars[k] == null ? '' : String(vars[k]);
    });
    return SV.slug(s) || 'file';
  };
  // all values a naming rule can use: built-in ones plus every participant detail (by its key)
  SV.NAME_TOKENS = ['code', 'num', 'position', 'take', 'project', 'delivery', 'speed'];
  SV.fileVars = function (p, r) {
    var S = (p && p.settings) || {}, v = {};
    (S.profile_fields || []).forEach(function (f) {
      if (f.key === 'name') return;
      var x = (r.fields || {})[f.key]; v[f.key] = x == null || x === '' ? 'unknown' : x;
    });
    var digits = parseInt(String(r.code || '').replace(/\D/g, ''), 10);
    v.code = r.code; v.position = r.position; v.take = r.take; v.project = SV.slug(p.name); v.delivery = r.delivery;
    v.num = isNaN(digits) ? '' : digits - 1 + (parseInt(S.file_start, 10) || 1);
    v.speed = SV.speedOf(p, r.position);
    return v;
  };
  SV.pad = function (n, w) { var s = String(n); while (s.length < w) s = '0' + s; return s; };
})();
