// Shared helpers for dashboard + owner panel. No innerHTML anywhere: all user data goes in via textContent.
window.$ = {
  csrf: (document.querySelector('meta[name=csrf]') || {}).content || '',
  h: function (tag, attrs) {
    var el = document.createElement(tag);
    attrs = attrs || {};
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') el.className = v;
      else if (k === 'style') el.setAttribute('style', v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(arguments[i]);
    function add(c) {
      if (c == null || c === false) return;
      if (Array.isArray(c)) return c.forEach(add);
      el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
    }
    return el;
  },
  api: function (method, url, body, isForm) {
    var opt = { method: method, headers: { 'x-csrf-token': $.csrf }, credentials: 'same-origin' };
    if (body && isForm) opt.body = body;
    else if (body) { opt.headers['content-type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { if (r.status === 401) location.href = '/login'; throw new Error(j.error || 'Request failed'); }
        return j;
      });
    });
  },
  flash: function (msg, err) {
    var f = $.h('div', { class: 'flash' + (err ? ' err' : '') }, msg);
    document.body.appendChild(f);
    setTimeout(function () { f.remove(); }, 2600);
  },
  fail: function (e) { $.flash(e.message || 'Something went wrong', true); },
  date: function (ts) { return ts ? new Date(ts).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : '—'; },
  copy: function (text) {
    var ok = function () { $.flash('Copied!'); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, function () { $.flash(text); });
    else $.flash(text);
  },
  icon: function (name) { return $.h('span', { class: 'ico', style: '--i:url(/icons/' + encodeURIComponent(name) + '.svg)' }); },
};
