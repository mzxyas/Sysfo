(function () {
  var h = $.h, api = $.api;
  var app = document.getElementById('app');
  var S = null; // {user, links, linkLimit, platforms}

  function load() {
    return api('GET', '/api/me').then(function (d) { S = d; render(); }).catch($.fail);
  }

  function section(title, sub) {
    return h('section', { class: 'panel' }, h('h2', {}, title), sub ? h('p', { class: 'sub' }, sub) : null);
  }

  function render() {
    var u = S.user;
    app.replaceChildren(
      h('div', { class: 'row sp', style: 'margin-bottom:14px' },
        h('div', {}, h('h1', { style: 'font-size:22px;margin:0' }, 'Hi, ' + (u.display_name || u.username)),
          h('span', { class: 'muted' }, location.origin + '/' + u.username)),
        h('div', { class: 'row' },
          u.role === 'owner' ? h('span', { class: 'pill red' }, 'Owner') : null,
          u.premium ? h('span', { class: 'pill gold' }, 'Premium' + (u.lifetime ? ' · lifetime' : u.premium_until ? ' · until ' + new Date(u.premium_until).toLocaleDateString('en-GB') : '')) : h('span', { class: 'pill' }, 'Free'),
          h('span', { class: 'pill' }, u.views + ' views'),
          h('button', { class: 'btn small ghost', onclick: function () { $.copy(location.origin + '/' + u.username); } }, 'Copy link'))),
      h('div', { class: 'grid' }, h('div', {}, profileBox(), avatarBox(), accountBox()), h('div', {}, linksBox(), premiumBox()))
    );
  }

  // ---------- profile ----------
  function profileBox() {
    var u = S.user;
    var name = h('input', { value: u.display_name, maxlength: 32 });
    var bio = h('textarea', { maxlength: 200, placeholder: 'Say something…' }, u.bio);
    var bg = h('input', { type: 'color', value: u.bg_color });
    var views = h('input', { type: 'checkbox', checked: !!u.show_views });
    var box = section('Profile');
    box.append(
      h('label', {}, 'Display name', name),
      h('label', {}, 'Bio', bio),
      h('label', {}, 'Background color', bg),
      h('label', { class: 'check' }, views, 'Show view counter on my page'),
      h('button', { class: 'btn', onclick: function () { save({ display_name: name.value, bio: bio.value, bg_color: bg.value, show_views: views.checked }); } }, 'Save profile')
    );
    return box;
  }
  function save(patch) {
    var u = S.user;
    var body = Object.assign({
      display_name: u.display_name, bio: u.bio, bg_color: u.bg_color, show_views: u.show_views,
      accent: u.accent, grad_on: u.grad_on, grad_a: u.grad_a, grad_b: u.grad_b, grad_angle: u.grad_angle,
      card_blur: u.card_blur, card_opacity: u.card_opacity, name_effect: u.name_effect, avatar_shape: u.avatar_shape, particles: u.particles,
    }, patch);
    return api('POST', '/api/profile', body).then(function () { $.flash('Saved'); return load(); }).catch($.fail);
  }

  // ---------- avatar ----------
  function avatarBox() {
    var u = S.user;
    var file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', style: 'display:none' });
    file.addEventListener('change', function () {
      if (!file.files[0]) return;
      var fd = new FormData(); fd.append('file', file.files[0]);
      api('POST', '/api/avatar', fd, true).then(function () { $.flash('Profile picture updated'); load(); }).catch($.fail);
    });
    var box = section('Profile picture', 'PNG, JPG, GIF or WEBP · max 2 MB');
    box.append(h('div', { class: 'avatar-edit' },
      u.avatar ? h('img', { src: '/uploads/' + u.avatar, alt: '' }) : h('div', { class: 'ph' }, (u.display_name || u.username).slice(0, 1).toUpperCase()),
      h('div', { class: 'row' },
        h('button', { class: 'btn small', onclick: function () { file.click(); } }, 'Upload'),
        u.avatar ? h('button', { class: 'btn small danger', onclick: function () { api('DELETE', '/api/avatar').then(load).catch($.fail); } }, 'Remove') : null),
      file));
    return box;
  }

  // ---------- links ----------
  function linksBox() {
    var box = section('Socials & links', S.links.length + ' / ' + S.linkLimit + ' used · empty links stay hidden on your page');
    S.links.forEach(function (l, i) {
      var p = S.platforms.find(function (x) { return x.id === l.platform; }) || { name: l.platform, icon: 'link', placeholder: '' };
      var label = h('input', { class: 'lbl-in', value: l.label, placeholder: p.name, maxlength: 40, title: 'Label (optional)' });
      var url = h('input', { value: l.url.replace(/^mailto:/, ''), placeholder: p.placeholder });
      var row = h('div', { class: 'linkrow' + (l.enabled ? '' : ' off') },
        $.icon(p.icon), label, h('div', {}, url),
        h('div', { class: 'acts' },
        h('button', { class: 'btn small ghost', title: 'Save', onclick: function () { api('PUT', '/api/links/' + l.id, { label: label.value, url: url.value }).then(function () { $.flash('Saved'); load(); }).catch($.fail); } }, 'Save'),
        h('button', { class: 'btn small ghost', title: l.enabled ? 'Hide' : 'Show', onclick: function () { api('PUT', '/api/links/' + l.id, { enabled: !l.enabled }).then(load).catch($.fail); } }, l.enabled ? '👁' : '🚫'),
        h('button', { class: 'btn small ghost', title: 'Move up', disabled: i === 0, onclick: function () { move(i, -1); } }, '↑'),
        h('button', { class: 'btn small ghost', title: 'Move down', disabled: i === S.links.length - 1, onclick: function () { move(i, 1); } }, '↓'),
        h('button', { class: 'btn small danger', title: 'Delete', onclick: function () { if (confirm('Delete this link?')) api('DELETE', '/api/links/' + l.id).then(load).catch($.fail); } }, '✕')));
      box.append(row);
    });

    var sel = h('select', {}, S.platforms.map(function (p) { return h('option', { value: p.id }, p.name); }));
    var url = h('input', { placeholder: S.platforms[0].placeholder });
    var lbl = h('input', { placeholder: 'Label (optional)', maxlength: 40 });
    sel.addEventListener('change', function () { url.placeholder = (S.platforms.find(function (p) { return p.id === sel.value; }) || {}).placeholder || ''; });
    box.append(h('div', { style: 'border-top:1px solid var(--line);margin-top:14px;padding-top:14px' },
      h('h3', { style: 'font-size:14px' }, 'Add a link'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, sel), h('div', { class: 'grow' }, lbl)),
      h('div', { class: 'row', style: 'margin-top:8px' }, h('div', { class: 'grow' }, url),
        h('button', { class: 'btn', onclick: function () { api('POST', '/api/links', { platform: sel.value, url: url.value, label: lbl.value }).then(function () { $.flash('Added'); load(); }).catch($.fail); } }, 'Add'))));
    return box;
  }
  function move(i, d) {
    var ids = S.links.map(function (l) { return l.id; });
    var j = i + d; if (j < 0 || j >= ids.length) return;
    var t = ids[i]; ids[i] = ids[j]; ids[j] = t;
    api('POST', '/api/links-order', { ids: ids }).then(load).catch($.fail);
  }

  // ---------- premium ----------
  function premiumBox() {
    var u = S.user, on = u.premium;
    var box = section('Premium customization', 'Accent color, gradients, background image, glass card, name effects, avatar shape, particles');
    if (!on) box.append(h('div', { class: 'lockmsg' }, '🔒 Premium feature. Ask the owner for a premium invite or an upgrade.'));
    var accent = h('input', { type: 'color', value: u.accent });
    var gOn = h('input', { type: 'checkbox', checked: !!u.grad_on });
    var gA = h('input', { type: 'color', value: u.grad_a });
    var gB = h('input', { type: 'color', value: u.grad_b });
    var ang = h('input', { type: 'range', min: 0, max: 360, value: u.grad_angle });
    var blur = h('input', { type: 'range', min: 0, max: 24, value: u.card_blur });
    var op = h('input', { type: 'range', min: 0, max: 80, value: u.card_opacity });
    var eff = h('select', {}, ['none', 'glow', 'rainbow', 'shimmer'].map(function (v) { return h('option', { value: v, selected: u.name_effect === v }, v); }));
    var shape = h('select', {}, ['circle', 'rounded', 'square'].map(function (v) { return h('option', { value: v, selected: u.avatar_shape === v }, v); }));
    var part = h('input', { type: 'checkbox', checked: !!u.particles });
    var file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', style: 'display:none' });
    file.addEventListener('change', function () {
      if (!file.files[0]) return;
      var fd = new FormData(); fd.append('file', file.files[0]);
      api('POST', '/api/background', fd, true).then(function () { $.flash('Background updated'); load(); }).catch($.fail);
    });
    var inner = h('div', { class: on ? '' : 'locked' },
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Accent / name color', accent)), h('div', { class: 'grow' }, h('label', {}, 'Name effect', eff)), h('div', { class: 'grow' }, h('label', {}, 'Avatar shape', shape))),
      h('label', { class: 'check' }, gOn, 'Use gradient background'),
      h('div', { class: 'row' }, h('div', { class: 'grow' }, h('label', {}, 'Gradient A', gA)), h('div', { class: 'grow' }, h('label', {}, 'Gradient B', gB))),
      h('label', {}, 'Gradient angle', ang),
      h('label', {}, 'Card blur (glass effect)', blur),
      h('label', {}, 'Card darkness', op),
      h('label', { class: 'check' }, part, 'Floating particles'),
      h('div', { class: 'row', style: 'margin-bottom:14px' },
        h('button', { class: 'btn small ghost', onclick: function () { file.click(); } }, 'Upload background image'),
        u.bg_image ? h('button', { class: 'btn small danger', onclick: function () { api('DELETE', '/api/background').then(load).catch($.fail); } }, 'Remove image') : null, file),
      h('button', { class: 'btn', onclick: function () {
        save({ accent: accent.value, grad_on: gOn.checked, grad_a: gA.value, grad_b: gB.value, grad_angle: ang.value, card_blur: blur.value, card_opacity: op.value, name_effect: eff.value, avatar_shape: shape.value, particles: part.checked });
      } }, 'Save premium look'));
    box.append(inner);
    return box;
  }

  // ---------- account ----------
  function accountBox() {
    var cur = h('input', { type: 'password', autocomplete: 'current-password' });
    var nw = h('input', { type: 'password', autocomplete: 'new-password', minlength: 8 });
    var box = section('Account');
    box.append(
      h('label', {}, 'Current password', cur), h('label', {}, 'New password (min. 8)', nw),
      h('button', { class: 'btn', onclick: function () { api('POST', '/api/password', { current: cur.value, next: nw.value }).then(function () { cur.value = nw.value = ''; $.flash('Password changed'); }).catch($.fail); } }, 'Change password')
    );
    if (S.user.role !== 'owner') {
      box.append(h('div', { style: 'border-top:1px solid var(--line);margin-top:16px;padding-top:14px' },
        h('button', { class: 'btn small danger', onclick: function () {
          var pw = prompt('Type your password to permanently delete your account:');
          if (pw) api('POST', '/api/account/delete', { password: pw }).then(function () { location.href = '/'; }).catch($.fail);
        } }, 'Delete my account')));
    }
    return box;
  }

  load();
})();
