(function () {
  var h = $.h, api = $.api;
  var app = document.getElementById('app');
  var tab = 'overview';
  var fresh = null; // codes created in this view, kept on screen until you leave the tab
  var TABS = [['overview', 'Overview'], ['invites', 'Invites'], ['users', 'Users']];

  function shell(content) {
    app.replaceChildren(
      h('h1', { style: 'font-size:22px' }, 'Owner panel'),
      h('div', { class: 'tabs' }, TABS.map(function (t) {
        return h('button', { class: tab === t[0] ? 'on' : '', onclick: function () { tab = t[0]; fresh = null; go(); } }, t[1]);
      })),
      content);
  }
  function go() { (tab === 'overview' ? overview : tab === 'invites' ? invites : users)().catch($.fail); }

  // ---------- overview ----------
  function overview() {
    return api('GET', '/api/admin/overview').then(function (d) {
      var s = d.stats, st = d.settings;
      var reg = h('input', { type: 'checkbox', checked: st.registration_open });
      var fl = h('input', { type: 'number', min: 1, max: 200, value: st.free_link_limit });
      var pl = h('input', { type: 'number', min: 1, max: 200, value: st.premium_link_limit });
      shell(h('div', {},
        h('div', { class: 'stats' }, [['Users', s.users], ['Premium', s.premium], ['Banned', s.banned], ['Unused invites', s.invites_unused], ['Used invites', s.invites_used], ['Total views', s.views]].map(function (x) {
          return h('div', { class: 'stat' }, h('b', {}, Number(x[1]).toLocaleString('en-US')), h('span', {}, x[0]));
        })),
        h('section', { class: 'panel' }, h('h2', {}, 'Settings'),
          h('label', { class: 'check' }, reg, 'Registration open (turn off to block ALL signups, even with valid invites)'),
          h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Free link limit', fl)), h('div', { class: 'grow' }, h('label', {}, 'Premium link limit', pl))),
          h('button', { class: 'btn', onclick: function () {
            api('POST', '/api/admin/settings', { registration_open: reg.checked, free_link_limit: fl.value, premium_link_limit: pl.value }).then(function () { $.flash('Saved'); }).catch($.fail);
          } }, 'Save settings')),
        h('section', { class: 'panel' }, h('h2', {}, 'Activity log'), h('div', { class: 'tablewrap' }, h('table', {},
          h('tr', {}, h('th', {}, 'Time'), h('th', {}, 'Who'), h('th', {}, 'Action'), h('th', {}, 'Detail')),
          d.audit.map(function (a) { return h('tr', {}, h('td', {}, $.date(a.ts)), h('td', {}, a.actor), h('td', {}, a.action), h('td', { class: 'muted' }, a.detail)); }))))));
    });
  }

  // ---------- invites ----------
  function invites() {
    return api('GET', '/api/admin/invites').then(function (d) {
      var count = h('input', { type: 'number', min: 1, max: 50, value: 1 });
      var note = h('input', { placeholder: 'Note (e.g. who it is for)', maxlength: 80 });
      var prem = h('select', {},
        h('option', { value: '0' }, 'No premium'), h('option', { value: '7' }, 'Premium · 7 days'), h('option', { value: '30' }, 'Premium · 30 days'),
        h('option', { value: '90' }, 'Premium · 90 days'), h('option', { value: '365' }, 'Premium · 1 year'), h('option', { value: 'lifetime' }, 'Premium · lifetime'));
      var exp = h('select', {}, h('option', { value: '0' }, 'Never expires'), h('option', { value: '1' }, 'Expires in 1 day'), h('option', { value: '7' }, 'Expires in 7 days'), h('option', { value: '30' }, 'Expires in 30 days'));
      var out = h('div', {});
      var create = h('section', { class: 'panel' }, h('h2', {}, 'Create invites'), h('p', { class: 'sub' }, 'Each code works exactly once and is consumed atomically at signup.'),
        h('div', { class: 'row' }, h('div', { style: 'width:90px' }, h('label', {}, 'Amount', count)), h('div', { class: 'grow' }, h('label', {}, 'Note', note))),
        h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Premium', prem)), h('div', { class: 'grow' }, h('label', {}, 'Expiry', exp))),
        h('button', { class: 'btn', onclick: function () {
          var body = { count: count.value, note: note.value, expires_days: exp.value };
          if (prem.value === 'lifetime') body.premium = 'lifetime'; else body.premium_days = prem.value;
          api('POST', '/api/admin/invites', body).then(function (r) { fresh = r.codes; go(); }).catch($.fail);
        } }, 'Generate'), out);
      if (fresh) out.append(h('div', { class: 'panel', style: 'background:var(--panel2);margin-top:14px' },
        h('b', {}, 'New codes (click a code to copy its signup link):'),
        fresh.map(function (c) { return h('div', { class: 'mono code', style: 'margin-top:6px', onclick: function () { $.copy(location.origin + '/register?invite=' + c); } }, c); }),
        h('button', { class: 'btn small ghost', style: 'margin-top:10px', onclick: function () { $.copy(fresh.join('\n')); } }, 'Copy all codes')));

      var rows = d.invites.map(function (i) {
        var status = i.used_by ? h('span', { class: 'pill green' }, 'used by ' + i.used_by) : i.revoked ? h('span', { class: 'pill red' }, 'revoked') : (i.expires_at && i.expires_at < Date.now()) ? h('span', { class: 'pill red' }, 'expired') : h('span', { class: 'pill' }, 'unused');
        var perk = i.premium_days === 0 ? '—' : i.premium_days === -1 ? 'lifetime' : i.premium_days + 'd';
        return h('tr', {},
          h('td', { class: 'mono code', title: 'Click to copy signup link', onclick: function () { $.copy(location.origin + '/register?invite=' + i.code); } }, i.code),
          h('td', {}, status), h('td', {}, perk), h('td', { class: 'muted' }, i.note), h('td', { class: 'muted' }, $.date(i.created_at)),
          h('td', {}, !i.used_by && !i.revoked ? h('button', { class: 'btn small danger', onclick: function () { api('POST', '/api/admin/invites/' + i.id + '/revoke').then(go).catch($.fail); } }, 'Revoke') : null,
            !i.used_by ? h('button', { class: 'btn small ghost', style: 'margin-left:6px', onclick: function () { api('DELETE', '/api/admin/invites/' + i.id).then(go).catch($.fail); } }, 'Delete') : null));
      });
      shell(h('div', {}, create, h('section', { class: 'panel' }, h('h2', {}, 'All invites (' + d.invites.length + ')'), h('div', { class: 'tablewrap' }, h('table', {},
        h('tr', {}, ['Code', 'Status', 'Premium', 'Note', 'Created', ''].map(function (x) { return h('th', {}, x); })), rows)))));
    });
  }

  // ---------- users ----------
  var q = '';
  function users() {
    return api('GET', '/api/admin/users?q=' + encodeURIComponent(q)).then(function (d) {
      var search = h('input', { placeholder: 'Search username / display name…', value: q });
      search.addEventListener('keydown', function (e) { if (e.key === 'Enter') { q = search.value; go(); } });
      var rows = d.users.map(function (u) {
        var owner = u.role === 'owner';
        var days = h('select', { style: 'width:auto;padding:5px 8px;font-size:13px' },
          h('option', { value: '' }, 'Premium…'), h('option', { value: '7' }, '+7 days'), h('option', { value: '30' }, '+30 days'), h('option', { value: '365' }, '+1 year'), h('option', { value: 'lifetime' }, 'Lifetime'), h('option', { value: '0' }, 'Remove'));
        days.addEventListener('change', function () {
          if (days.value === '') return;
          api('POST', '/api/admin/users/' + u.id + '/premium', { days: days.value === 'lifetime' ? 'lifetime' : +days.value }).then(function () { $.flash('Updated'); go(); }).catch($.fail);
        });
        return h('tr', {},
          h('td', {}, h('a', { href: '/' + u.username, target: '_blank', rel: 'noopener' }, u.username), owner ? h('span', { class: 'pill red', style: 'margin-left:6px' }, 'owner') : null),
          h('td', {}, u.banned ? h('span', { class: 'pill red' }, 'banned') : u.premium ? h('span', { class: 'pill gold' }, u.lifetime ? 'lifetime' : 'premium') : h('span', { class: 'pill' }, 'free')),
          h('td', { class: 'muted' }, String(u.views)), h('td', { class: 'muted' }, $.date(u.created_at)),
          h('td', {}, owner ? h('span', { class: 'muted' }, '—') : h('div', { class: 'row' }, days,
            h('button', { class: 'btn small ghost', onclick: function () { api('POST', '/api/admin/users/' + u.id + '/ban', { banned: !u.banned }).then(go).catch($.fail); } }, u.banned ? 'Unban' : 'Ban'),
            h('button', { class: 'btn small ghost', onclick: function () {
              if (confirm('Reset password for ' + u.username + '?')) api('POST', '/api/admin/users/' + u.id + '/reset-password').then(function (r) { prompt('New password for ' + u.username + ' (copy it now):', r.password); }).catch($.fail);
            } }, 'Reset pw'),
            h('button', { class: 'btn small danger', onclick: function () {
              if (confirm('Permanently delete ' + u.username + ' and all their data?')) api('DELETE', '/api/admin/users/' + u.id).then(go).catch($.fail);
            } }, 'Delete'))));
      });
      shell(h('section', { class: 'panel' }, h('h2', {}, 'Users (' + d.users.length + ')'), h('div', { class: 'row', style: 'margin-bottom:12px' }, h('div', { class: 'grow' }, search), h('button', { class: 'btn', onclick: function () { q = search.value; go(); } }, 'Search')),
        h('div', { class: 'tablewrap' }, h('table', {}, h('tr', {}, ['User', 'Status', 'Views', 'Joined', 'Actions'].map(function (x) { return h('th', {}, x); })), rows))));
    });
  }

  go();
})();
