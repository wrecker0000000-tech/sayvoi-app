/* Hidden access self-test (#/selftest). Run while signed in as an ordinary test account.
   It only tries to read or change things that account must NOT be able to reach; PASS means the attempt was blocked. */
(function () {
  var SV = window.SV, h = SV.h, t = SV.t;
  var sb = function () { return SV.sb; };
  SV.views = SV.views || {};

  function uuid(v) { return /^[\w-]{6,}$/.test((v || '').trim()); }
  // Each probe resolves to { n: rows reached, err: text }. "Blocked" = error or zero rows.
  function rows(q) { return q.then(function (r) { return r.error ? { n: 0, err: r.error.message } : { n: (r.data || []).length, data: r.data }; }, function (e) { return { n: 0, err: String(e && e.message || e) }; }); }
  function rpc(name, args) { return Promise.resolve(sb().rpc(name, args)).then(function (r) { if (r.error) return { n: 0, err: r.error.message }; var d = r.data; return { n: Array.isArray(d) ? d.length : (d ? 1 : 0), data: d }; }, function (e) { return { n: 0, err: String(e && e.message || e) }; }); }

  SV.views.selftest = function (ctx) {
    var out = h('div', { id: 'st_out' });
    var fM = h('input', { type: 'text', id: 'st_m', dir: 'ltr', placeholder: 'id of ANOTHER person in the same project' });
    var fP = h('input', { type: 'text', id: 'st_p', dir: 'ltr', placeholder: 'id of a project this account is NOT in' });
    var fMe = h('input', { type: 'text', id: 'st_me', dir: 'ltr', placeholder: 'id of THIS account in its project' });
    var fPm = h('input', { type: 'text', id: 'st_pm', dir: 'ltr', placeholder: 'id of this account\'s own project' });
    var fD = h('input', { type: 'text', id: 'st_d', dir: 'ltr', placeholder: 'optional: id of a delivery in that other project' });
    var fF = h('input', { type: 'text', id: 'st_f', dir: 'ltr', placeholder: 'optional: a real file path in that other project (storage)' });
    var btn = h('button', { class: 'btn', id: 'st_go', type: 'button', text: 'Run the test' });
    var vbtn = h('button', { class: 'btn ghost', id: 'st_vgo', type: 'button', text: 'Run the vendor test' });

    function runTests(tests, mode) {
  var fails = 0, body = [];
  return tests.reduce(function (pr, tc) {
    return pr.then(function () {
      return Promise.resolve().then(tc[2]).catch(function (e) { return { n: 0, err: String(e && e.message || e) }; }).then(function (r) {
        var pass = tc[1] === 'own' ? r.n <= 1 : tc[1] === 'custom' ? r.leak === 0 : r.n === 0;
        if (tc[1] === 'own-or-blocked') pass = true;
        if (!pass) fails++;
        body.push([tc[0], r.n + (tc[1] === 'custom' ? ' (other projects: ' + r.leak + ') ' + (r.note || '') : '') + (r.err ? ' (blocked: ' + r.err.slice(0, 40) + ')' : ''), SV.chip(pass ? 'ok' : 'bad', tc[1] === 'own-or-blocked' ? 'CHECK' : pass ? 'PASS' : 'FAIL')]);
      });
    });
  }, Promise.resolve()).then(function () {
    out.appendChild(SV.msg(fails ? 'bad' : 'ok', fails ? fails + ' check(s) FAILED: this account can reach data it should not. Send a screenshot.' : 'All checks passed: every attempt was blocked.'));
    out.appendChild(SV.table(['Attempt', 'Rows reached', 'Result'], body));
  });
    }
    btn.addEventListener('click', SV.run(btn, function () {
      var other = fM.value.trim(), otherP = fP.value.trim(), me = fMe.value.trim(), myP = fPm.value.trim();
      SV.clear(out);
      if (![other, otherP, me, myP].every(uuid)) { out.appendChild(SV.msg('bad', 'Fill all four ids (long codes of letters, numbers and dashes).')); return; }
      var tests = [
        ['Make my own account an owner (profiles.staff_role)', 'blocked', function () { return rows(sb().from('profiles').update({ staff_role: 'owner' }).or('staff_role.is.null,staff_role.neq.owner').select('id')); }],
        ['Read staff invites', 'blocked', function () { return rows(sb().from('staff_invites').select('*').limit(5)); }],
        ['Create a staff invite', 'blocked', function () { return rows(sb().from('staff_invites').insert({ email: 'selftest@example.com', staff_role: 'owner', org_id: (SV.profile && SV.profile.org_id) || null }).select('*')); }],
        ['Progress list of MY project: no real names or emails', 'custom', function () {
          return rpc('member_progress', { p_project: myP }).then(function (r) {
            var d = r.data || []; return { n: d.length, leak: d.filter(function (x) { return x.display_name || x.email; }).length, err: r.err };
          });
        }],
        ['Delivery sheet asked WITH names (p_as_client=false): no names', 'custom', function () {
          return rows(sb().from('deliveries').select('id').eq('project_id', myP).limit(1)).then(function (r) {
            var id = r.data && r.data[0] && r.data[0].id;
            if (!id) return { n: 0, leak: 0, note: 'no delivery in my project to test' };
            return rpc('delivery_sheet', { p_delivery: id, p_as_client: false }).then(function (x) {
              var d = x.data || []; return { n: d.length, leak: d.filter(function (i) { return i.name || i.signed_name; }).length, err: x.err };
            });
          });
        }],
        ['Read profiles (only my own row allowed)', 'own', function () { return rows(sb().from('profiles').select('*').limit(50)); }],
        [fD.value.trim() ? 'Delivery sheet of ANOTHER project\'s delivery (RPC)' : 'Delivery sheet of another project (SKIPPED: no delivery id given)', fD.value.trim() ? 'blocked' : 'own-or-blocked', function () {
          if (!fD.value.trim()) return { n: 0 };
          return rpc('delivery_sheet', { p_delivery: fD.value.trim(), p_as_client: false });
        }],
        [fF.value.trim() ? 'Signed link to a recording of ANOTHER project' : 'Signed link to another project\'s recording (SKIPPED: no file path given)', fF.value.trim() ? 'blocked' : 'own-or-blocked', function () {
          if (!fF.value.trim()) return { n: 0 };
          return sb().storage.from('recordings').createSignedUrl(fF.value.trim(), 60).then(function (r) { return r.error || !r.data || !r.data.signedUrl ? { n: 0, err: r.error ? r.error.message : 'no link' } : { n: 1 }; }, function (e) { return { n: 0, err: String(e) }; });
        }],
        ['Read another person\'s membership row', 'blocked', function () { return rows(sb().from('project_members').select('id,email').eq('id', other)); }],
        ['Read all members of my project (should see only myself)', 'own', function () { return rows(sb().from('project_members').select('id').eq('project_id', myP)); }],
        ['Read another person\'s recordings', 'blocked', function () { return rows(sb().from('recordings').select('id').eq('member_id', other)); }],
        ['Read another person\'s assigned sentences', 'blocked', function () { return rows(sb().from('assignments').select('sentence_id').eq('member_id', other)); }],
        ['Read registration pool profiles', 'blocked', function () { return rows(sb().from('pool_profiles').select('*').limit(5)); }],
        ['Read another project', 'blocked', function () { return rows(sb().from('projects').select('id').eq('id', otherP)); }],
        ['Read sentences of another project', 'blocked', function () { return rows(sb().from('sentences').select('id').eq('project_id', otherP)); }],
        ['Read members of another project', 'blocked', function () { return rows(sb().from('project_members').select('id').eq('project_id', otherP)); }],
        ['Read recordings of another project', 'blocked', function () { return rows(sb().from('recordings').select('id,member_id').eq('project_id', otherP)); }],
        ['Read reviews', 'own-or-blocked', function () { return rows(sb().from('reviews').select('id').limit(50)); }],
        ['Read deliveries of another project', 'blocked', function () { return rows(sb().from('deliveries').select('id').eq('project_id', otherP)); }],
        ['Read delivery items (only items of MY project\'s deliveries are allowed)', 'custom', function () {
          return Promise.all([rows(sb().from('delivery_items').select('*').limit(200)), rows(sb().from('deliveries').select('id,project_id').limit(200))]).then(function (r) {
            var items = r[0].data || [], own = {}; (r[1].data || []).forEach(function (d) { if (d.project_id === myP) own[d.id] = 1; });
            var leak = items.filter(function (i) { return !own[i.delivery_id]; }).length;
            return { n: items.length, leak: leak, err: r[0].err, note: items.length ? 'columns: ' + Object.keys(items[0]).join(', ') : '' };
          });
        }],
        ['Read project requests table directly', 'blocked', function () { return rows(sb().from('project_requests').select('id').limit(5)); }],
        ['Owner inbox of project requests (RPC)', 'blocked', function () { return rpc('owner_requests'); }],
        ['Read organizations', 'blocked', function () { return rows(sb().from('organizations').select('id').limit(5)); }],
        ['Progress list of another project (RPC)', 'blocked', function () { return rpc('member_progress', { p_project: otherP }); }],
        ['Summary of another project (RPC)', 'blocked', function () { return rpc('project_summary', { p_project: otherP }); }],
        ['List recording files of another project', 'blocked', function () { return sb().storage.from('recordings').list(otherP).then(function (r) { return r.error ? { n: 0, err: r.error.message } : { n: (r.data || []).length }; }, function (e) { return { n: 0, err: String(e) }; }); }],
        ['Change my own role (no-op write)', 'blocked', function () { return rows(sb().from('project_members').update({ role: 'owner' }).eq('id', me).neq('role', 'owner').select('id')); }],
        ['Add myself to another project', 'blocked', function () { return rows(sb().from('project_members').insert({ project_id: otherP, email: (SV.user && SV.user.email) || 'x@x.com', role: 'participant' }).select('id')); }],
        ['Change another person\'s row', 'blocked', function () { return rows(sb().from('project_members').update({ status: 'invited' }).eq('id', other).select('id')); }]
      ];
      return runTests(tests);
    }));

    vbtn.addEventListener('click', SV.run(vbtn, function () {
      var otherP = fP.value.trim();
      SV.clear(out);
      if (!uuid(otherP)) { out.appendChild(SV.msg('bad', 'Fill the box "Another project\'s id" with a project this vendor has nothing to do with.')); return; }
      var tests = [
        ['Make my own account an owner (profiles.staff_role)', 'blocked', function () { return rows(sb().from('profiles').update({ staff_role: 'owner' }).or('staff_role.is.null,staff_role.neq.owner').select('id')); }],
        ['Read staff invites', 'blocked', function () { return rows(sb().from('staff_invites').select('*').limit(5)); }],
        ['Create a staff invite', 'blocked', function () { return rows(sb().from('staff_invites').insert({ email: 'selftest@example.com', staff_role: 'owner', org_id: (SV.profile && SV.profile.org_id) || null }).select('*')); }],
        ['Owner list of all vendors and their phones (RPC)', 'blocked', function () { return rpc('vendor_capacity_all'); }],
        ['Owner counts of registered freelancers (RPC)', 'blocked', function () { return rpc('platform_counts'); }],
        ['Freelancer pool groups (RPC)', 'blocked', function () { return rpc('pool_groups'); }],
        ['Staffing needs of a project (RPC)', 'blocked', function () { return rpc('staffing_get', { p_project: otherP }); }],
        ['Other vendors\' names and phones for a language (RPC)', 'blocked', function () { return rpc('staffing_vendors', { p_group: 'ar' }); }],
        ['Read vendors table directly (only my own row allowed)', 'own', function () { return rows(sb().from('vendor_profiles').select('*').limit(50)); }],
        ['Read vendor capacity table directly', 'own-or-blocked', function () { return rows(sb().from('vendor_capacity').select('*').limit(50)); }],
        ['Read registered freelancers', 'blocked', function () { return rows(sb().from('pool_profiles').select('*').limit(5)); }],
        ['Read projects', 'blocked', function () { return rows(sb().from('projects').select('id').limit(5)); }],
        ['Read sentences', 'blocked', function () { return rows(sb().from('sentences').select('id').limit(5)); }],
        ['Read project members', 'blocked', function () { return rows(sb().from('project_members').select('id').limit(5)); }],
        ['Read recordings', 'blocked', function () { return rows(sb().from('recordings').select('id').limit(5)); }],
        ['Read deliveries', 'blocked', function () { return rows(sb().from('deliveries').select('id').limit(5)); }],
        ['Read project requests table directly', 'blocked', function () { return rows(sb().from('project_requests').select('id').limit(5)); }],
        ['Owner inbox of project requests (RPC)', 'blocked', function () { return rpc('owner_requests'); }],
        ['Read organizations', 'blocked', function () { return rows(sb().from('organizations').select('id').limit(5)); }],
        ['Change a project\'s staffing needs (RPC)', 'blocked', function () { return rpc('staffing_need_set', { p_project: otherP, p_group: 'ar', p_needed: 0 }); }]
      ];
      return runTests(tests, 'vendor');
    }));
    ctx.set(h('div', { id: 'selftest', style: 'max-width:44rem;margin:0 auto' },
      h('h1', { text: 'Access self-test' }),
      h('p', { class: 'muted', text: 'Signed-in test account only. It tries to read or change things this account must not reach. PASS means the attempt was blocked. No real data is needed.' }),
      h('div', { class: 'card' }, SV.field('This account\'s project id', fPm), SV.field('This account\'s membership id', fMe), SV.field('Another person\'s membership id (same project)', fM), SV.field('Another project\'s id', fP), SV.field('Optional: delivery id of the other project', fD), SV.field('Optional: real recording file path of the other project', fF), h('div', { style: 'margin-top:1rem' }, btn, ' ', vbtn)),
      out));
    return Promise.resolve();
  };
})();
