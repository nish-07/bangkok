/* Trip Split UI. Plain JS, no libraries, fully offline. */
(function () {
  'use strict';
  var C = window.Core;
  var B = window.AndroidBridge || null;
  var KEY = 'tripsplit-state-v1';
  var CATS = ['Hotel', 'Food', 'Drinks', 'Transport', 'Activities', 'Shopping', 'Other'];
  var COLORS = ['#0e5e6f', '#c8412b', '#7a4fb5', '#1f8a5b', '#b7791f', '#2b6cb0', '#9c3d72', '#4a5568'];

  var S = load();
  var ui = { tab: 'home', viewPerson: null, sheet: null, expFilter: 'all', sms: null };

  /* ---------- storage ---------- */
  function load() {
    var raw = '';
    try { raw = B ? B.load() : (localStorage.getItem(KEY) || ''); } catch (e) { raw = ''; }
    var st = C.emptyState();
    if (raw) {
      try { var p = JSON.parse(raw); Object.keys(p).forEach(function (k) { st[k] = p[k]; }); } catch (e) { /* keep empty */ }
    }
    return st;
  }
  function save() {
    var json = JSON.stringify(S);
    try { if (B) B.save(json); else localStorage.setItem(KEY, json); } catch (e) { toast('Could not save: ' + e.message); }
  }

  /* ---------- helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, rootEl) { return (rootEl || document).querySelector(sel); }
  function $$(sel, rootEl) { return Array.prototype.slice.call((rootEl || document).querySelectorAll(sel)); }
  function fmt(n, dp) {
    n = Number(n) || 0;
    return n.toLocaleString('en-IN', { minimumFractionDigits: dp == null ? 0 : dp, maximumFractionDigits: dp == null ? 2 : dp });
  }
  function thb(n) { return '฿' + fmt(n); }
  function inr(n) { return '₹' + fmt(Math.round(n)); }
  function rate() { return (S.rate && S.rate.inrPerThb) || 2.85; }
  function inrOf(thbAmt) { return inr(thbAmt * rate()); }
  function money(amount, cur) { return cur === 'INR' ? inr(amount) : thb(amount); }
  function today() {
    var d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  }
  function prettyDate(iso) {
    if (!iso) return '';
    var d = new Date(iso + 'T00:00:00');
    return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  }
  function members() {
    return C.live(S.members).sort(function (a, b) { return (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name); });
  }
  function name(id) { var m = S.members[id]; return m ? m.name : 'Someone'; }
  function colorOf(id) {
    var ms = Object.keys(S.members).sort(function (a, b) { return (S.members[a].order || 0) - (S.members[b].order || 0); });
    var i = ms.indexOf(id); return COLORS[(i < 0 ? 0 : i) % COLORS.length];
  }
  function avatar(id) {
    return '<span class="avatar" style="background:' + colorOf(id) + '">' + esc((name(id)[0] || '?').toUpperCase()) + '</span>';
  }
  function touch(rec) { rec.updatedAt = Date.now(); return rec; }
  function toast(msg) {
    $$('.toast').forEach(function (o) { o.remove(); });
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2600);
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var d = document.createElement('div'); d.className = 'dialog';
      d.innerHTML = '<div class="box" role="dialog" aria-modal="true"><h3 style="margin:0">' + esc(title) + '</h3>' +
        '<div class="note">' + esc(text) + '</div><div class="btns">' +
        '<button class="btn secondary" id="dlg-no">Cancel</button>' +
        '<button class="btn' + (danger ? ' danger' : '') + '" id="dlg-ok">' + esc(okLabel) + '</button></div></div>';
      document.body.appendChild(d);
      $('#dlg-no', d).onclick = function () { d.remove(); resolve(false); };
      $('#dlg-ok', d).onclick = function () { d.remove(); resolve(true); };
    });
  }
  var ICONS = {
    home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    me: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
    sms: '<path d="M4 5h16v11H8l-4 4z"/><path d="M8 10h8"/>',
    more: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'
  };
  function icon(k) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[k] + '</svg>'; }

  /* ---------- render ---------- */
  var app = document.getElementById('app');

  function render() {
    if (!members().length) return renderSetup();
    if (!S.me || !S.members[S.me] || S.members[S.me].deleted) return renderWhoAmI();
    var body = { home: viewHome, expenses: viewExpenses, me: viewPerson, sms: viewSms, more: viewMore }[ui.tab]();
    var titles = { home: 'Group balance', expenses: 'All expenses', me: 'Spending tracker', sms: 'Bank SMS', more: 'Trip settings' };
    app.innerHTML =
      '<header class="top"><div class="trip">' + esc(S.tripName || 'Trip') + ' · 1 ฿ = ₹' + fmt(rate(), 2) + '</div><h1>' + titles[ui.tab] + '</h1></header>' +
      '<main id="main">' + body + '</main>' +
      '<button class="fab" id="fab" aria-label="Add expense">+</button>' +
      '<nav class="tabs">' + [['home', 'Home'], ['expenses', 'Expenses'], ['me', 'Tracker'], ['sms', 'Bank SMS'], ['more', 'More']].map(function (t) {
        return '<button data-tab="' + t[0] + '"' + (ui.tab === t[0] ? ' aria-current="page"' : '') + '>' + icon({ home: 'home', expenses: 'list', me: 'me', sms: 'sms', more: 'more' }[t[0]]) + t[1] + '</button>';
      }).join('') + '</nav>';
    $$('nav.tabs button').forEach(function (b) { b.onclick = function () { ui.tab = b.dataset.tab; if (ui.tab === 'me') ui.viewPerson = null; render(); }; });
    $('#fab').onclick = function () { openExpense(null); };
    bind[ui.tab] && bind[ui.tab]();
  }

  /* ----- first run ----- */
  function renderSetup() {
    app.innerHTML = '<header class="top"><div class="trip">Offline group expenses</div><h1>Start your trip</h1></header>' +
      '<main><div class="card"><h2>New trip</h2>' +
      '<label class="f">Trip name<input id="s-trip" value="Thailand Bachelor Trip"></label>' +
      '<label class="f">Exchange rate (₹ for 1 ฿)<input id="s-rate" type="number" step="0.01" inputmode="decimal" value="2.85"></label>' +
      '<div class="note">Add everyone going. One person sets this up, then sends the sync file to the others.</div>' +
      '<div id="s-names" style="display:flex;flex-direction:column;gap:8px">' +
      [1, 2, 3, 4, 5].map(function (i) { return '<input class="s-name" placeholder="Friend ' + i + ' name" aria-label="Friend ' + i + ' name">'; }).join('') +
      '</div><button class="btn secondary" id="s-add">Add another person</button>' +
      '<button class="btn" id="s-go">Create trip</button></div>' +
      '<div class="card"><h2>Already set up by a friend?</h2><div class="note">Open the sync file he sent you on WhatsApp, or pick it here.</div>' +
      '<button class="btn secondary" id="s-join">Join with sync file</button></div></main>';
    $('#s-add').onclick = function () {
      var i = document.createElement('input'); i.className = 's-name'; i.placeholder = 'Name';
      $('#s-names').appendChild(i); i.focus();
    };
    $('#s-go').onclick = function () {
      var names = $$('.s-name').map(function (i) { return i.value.trim(); }).filter(Boolean);
      if (names.length < 2) return toast('Add at least two names.');
      S.tripName = $('#s-trip').value.trim() || 'Trip'; S.tripUpdatedAt = Date.now();
      var r = parseFloat($('#s-rate').value); if (r > 0) S.rate = { inrPerThb: r, updatedAt: Date.now() };
      names.forEach(function (n, i) { var id = C.uid(); S.members[id] = touch({ id: id, name: n, order: i }); });
      save(); render();
    };
    $('#s-join').onclick = pickSyncFile;
  }

  function renderWhoAmI() {
    app.innerHTML = '<header class="top"><div class="trip">' + esc(S.tripName) + '</div><h1>Who are you?</h1></header>' +
      '<main><div class="card"><div class="note">This phone will add expenses as you by default.</div><div class="list">' +
      members().map(function (m) { return '<div class="row tap" data-id="' + m.id + '">' + avatar(m.id) + '<div class="grow title">' + esc(m.name) + '</div></div>'; }).join('') +
      '</div></div></main>';
    $$('[data-id]').forEach(function (r) { r.onclick = function () { S.me = r.dataset.id; save(); render(); }; });
  }

  /* ----- Home ----- */
  function viewHome() {
    var net = C.balances(S);
    var mine = C.fromCents(net[S.me] || 0);
    var total = C.groupTotalThb(S);
    var plan = C.settleUp(S);
    var maxAbs = Math.max.apply(null, members().map(function (m) { return Math.abs(net[m.id] || 0); }).concat([1]));
    var recent = C.live(S.expenses).sort(sortExp).slice(0, 5);
    return '<div class="hero">' +
      '<div><div class="k">' + (mine >= 0 ? 'You get back' : 'You owe') + '</div><div class="v num ' + (mine >= 0 ? 'pos' : 'neg') + '">' + thb(Math.abs(mine)) + '</div><div class="s num">' + inrOf(Math.abs(mine)) + '</div></div>' +
      '<div><div class="k">Group spent</div><div class="v num">' + thb(total) + '</div><div class="s num">' + inrOf(total) + '</div></div></div>' +
      '<div class="card"><h2>Settle up</h2>' + (plan.length ? '<div class="list">' + plan.map(function (p, i) {
        return '<div class="row">' + avatar(p.from) + '<div class="grow"><div class="title">' + esc(name(p.from)) + ' → ' + esc(name(p.to)) + '</div><div class="sub num">' + inrOf(p.amountThb) + '</div></div>' +
          '<div class="amt num">' + thb(p.amountThb) + '</div><button class="btn small secondary" data-settle="' + i + '">Paid</button></div>';
      }).join('') + '</div><button class="btn ghost" id="share-summary">Share summary on WhatsApp</button>' : '<div class="empty">Everyone is even.</div>') + '</div>' +
      '<div class="card"><h2>Balances</h2><div class="list">' + members().map(function (m) {
        var c = net[m.id] || 0, v = C.fromCents(c);
        return '<div class="row">' + avatar(m.id) + '<div class="grow"><div class="title">' + esc(m.name) + (m.id === S.me ? ' (you)' : '') + '</div>' +
          '<div class="bar ' + (c < 0 ? 'debt' : 'cred') + '"><i style="width:' + Math.round(Math.abs(c) / maxAbs * 100) + '%"></i></div></div>' +
          '<div class="amt num ' + (c < -50 ? 'neg' : c > 50 ? 'pos' : '') + '">' + (c > 50 ? '+' : c < -50 ? '−' : '') + thb(Math.abs(v)) + '</div></div>';
      }).join('') + '</div></div>' +
      '<div class="card"><h2>Recent</h2>' + (recent.length ? '<div class="list">' + recent.map(expRow).join('') + '</div>' : '<div class="empty">No expenses yet. Tap + to add the first one.</div>') + '</div>';
  }
  var bind = {};
  bind.home = function () {
    var plan = C.settleUp(S);
    $$('[data-settle]').forEach(function (b) {
      b.onclick = function () {
        var p = plan[+b.dataset.settle];
        confirmBox('Record payment', name(p.from) + ' paid ' + name(p.to) + ' ' + thb(p.amountThb) + ' (' + inrOf(p.amountThb) + ')?', 'Record').then(function (ok) {
          if (!ok) return;
          var id = C.uid();
          S.settlements[id] = touch({ id: id, from: p.from, to: p.to, amountThb: p.amountThb, date: today(), by: S.me });
          save(); render(); toast('Payment recorded');
        });
      };
    });
    var sh = $('#share-summary');
    if (sh) sh.onclick = function () {
      var lines = [S.tripName + ' – settle up', 'Group spent ' + thb(C.groupTotalThb(S)) + ' (' + inrOf(C.groupTotalThb(S)) + ')', ''];
      plan.forEach(function (p) { lines.push(name(p.from) + ' pays ' + name(p.to) + ': ' + thb(p.amountThb) + ' / ' + inrOf(p.amountThb)); });
      shareText(lines.join('\n'));
    };
    bindExpRows();
  };

  function sortExp(a, b) { return (b.date || '').localeCompare(a.date || '') || (b.createdAt || b.updatedAt) - (a.createdAt || a.updatedAt); }
  function expRow(e) {
    var shares = C.sharesThbCents(e);
    var n = Object.keys(shares).length;
    var mine = C.fromCents(shares[S.me] || 0);
    var who = n === 1 ? (Object.keys(shares)[0] === e.paidBy ? 'personal' : 'for ' + name(Object.keys(shares)[0])) : 'split ' + n + ' ways';
    var thbTotal = C.fromCents(C.expenseThbCents(e));
    return '<div class="row tap" data-exp="' + e.id + '">' + avatar(e.paidBy) +
      '<div class="grow"><div class="title">' + esc(e.title || e.category || 'Expense') + '</div><div class="sub">' + esc(name(e.paidBy)) + ' paid · ' + who + ' · ' + esc(e.category || '') + '</div></div>' +
      '<div class="amt num">' + money(e.amount, e.currency) + '<small>' + (e.currency === 'INR' ? thb(thbTotal) : (mine ? 'your share ' + thb(mine) : inrOf(thbTotal))) + '</small></div></div>';
  }
  function bindExpRows() {
    $$('[data-exp]').forEach(function (r) { r.onclick = function () { openExpense(S.expenses[r.dataset.exp]); }; });
  }

  /* ----- Expenses list ----- */
  function viewExpenses() {
    var f = ui.expFilter;
    var list = C.live(S.expenses).filter(function (e) {
      if (f === 'all') return true;
      return e.paidBy === f || C.sharesThbCents(e)[f];
    }).sort(sortExp);
    var out = '<div class="chips"><button class="chip" data-f="all" aria-pressed="' + (f === 'all') + '">Everyone</button>' +
      members().map(function (m) { return '<button class="chip" data-f="' + m.id + '" aria-pressed="' + (f === m.id) + '">' + esc(m.name) + '</button>'; }).join('') + '</div>';
    if (!list.length) return out + '<div class="card"><div class="empty">No expenses here yet.</div></div>';
    var byDate = {};
    list.forEach(function (e) { (byDate[e.date] = byDate[e.date] || []).push(e); });
    Object.keys(byDate).sort().reverse().forEach(function (d) {
      var dayTotal = byDate[d].reduce(function (a, e) { return a + C.expenseThbCents(e); }, 0);
      out += '<div class="row"><div class="grow date-h">' + esc(prettyDate(d)) + '</div><div class="note num">' + thb(C.fromCents(dayTotal)) + '</div></div>' +
        '<div class="card" style="padding:4px 14px"><div class="list">' + byDate[d].map(expRow).join('') + '</div></div>';
    });
    var st = C.live(S.settlements).sort(function (a, b) { return b.updatedAt - a.updatedAt; });
    if (st.length) {
      out += '<div class="date-h">Payments between friends</div><div class="card" style="padding:4px 14px"><div class="list">' + st.map(function (s) {
        return '<div class="row">' + avatar(s.from) + '<div class="grow"><div class="title">' + esc(name(s.from)) + ' paid ' + esc(name(s.to)) + '</div><div class="sub">' + esc(prettyDate(s.date)) + '</div></div>' +
          '<div class="amt num">' + thb(s.amountThb) + '</div><button class="btn ghost small" data-undo="' + s.id + '" aria-label="Remove payment">✕</button></div>';
      }).join('') + '</div></div>';
    }
    return out;
  }
  bind.expenses = function () {
    $$('[data-f]').forEach(function (c) { c.onclick = function () { ui.expFilter = c.dataset.f; render(); }; });
    $$('[data-undo]').forEach(function (b) {
      b.onclick = function () {
        confirmBox('Remove payment?', 'This payment will no longer count toward balances.', 'Remove', true).then(function (ok) {
          if (!ok) return; var s = S.settlements[b.dataset.undo]; s.deleted = true; touch(s); save(); render();
        });
      };
    });
    bindExpRows();
  };

  /* ----- Individual tracker ----- */
  function viewPerson() {
    var pid = ui.viewPerson || S.me;
    var p = C.personStats(S, pid);
    var maxCat = Math.max.apply(null, p.categories.map(function (c) { return c.thb; }).concat([1]));
    var out = '<div class="chips">' + members().map(function (m) {
      return '<button class="chip" data-p="' + m.id + '" aria-pressed="' + (pid === m.id) + '">' + esc(m.name) + (m.id === S.me ? ' (you)' : '') + '</button>';
    }).join('') + '</div>';
    out += '<div class="hero">' +
      '<div><div class="k">' + esc(name(pid)) + ' spent</div><div class="v num">' + thb(p.spentThb) + '</div><div class="s num">' + inrOf(p.spentThb) + '</div></div>' +
      '<div><div class="k">Paid for the group</div><div class="v num">' + thb(p.paidThb) + '</div><div class="s num ' + (p.netThb >= 0 ? 'pos' : 'neg') + '">' + (p.netThb >= 0 ? 'gets back ' : 'owes ') + thb(Math.abs(p.netThb)) + '</div></div></div>';
    out += '<div class="card"><h2>Money & cards</h2>' + (p.wallets.length ? '<div class="list">' + p.wallets.map(function (w) {
      var cur = w.wallet.currency;
      return '<div class="row"><div class="grow"><div class="title">' + esc(w.wallet.name) + ' <span class="pill">' + cur + '</span></div>' +
        '<div class="sub num" style="white-space:normal">' + (cur === 'THB' ? 'Loaded ' + thb(w.loadedThb) + ' for ' + inr(w.loadedInr) + (w.effectiveRate ? ' · ₹' + fmt(w.effectiveRate, 2) + '/฿' : '') : 'Spent ' + inr(w.spent)) + '</div></div>' +
        '<div class="amt num">' + (cur === 'THB' ? thb(w.balance) + '<small>left</small>' : inr(w.spent) + '<small>spent</small>') + '</div>' +
        (cur === 'THB' ? '<button class="btn small secondary" data-topup="' + w.wallet.id + '">Load</button>' : '') + '</div>';
    }).join('') + '</div>' : '<div class="note">Add your forex card, cash baht or Indian card to see how much is left.</div>') +
      '<button class="btn secondary" id="add-wallet">Add card or cash</button></div>';
    out += '<div class="card"><h2>Where the money went</h2>' + (p.categories.length ? '<div class="list">' + p.categories.map(function (c) {
      return '<div class="row"><div style="width:88px" class="title">' + esc(c.category) + '</div><div class="grow"><div class="bar"><i style="width:' + Math.round(c.thb / maxCat * 100) + '%"></i></div></div><div class="amt num">' + thb(c.thb) + '<small>' + inrOf(c.thb) + '</small></div></div>';
    }).join('') + '</div>' : '<div class="empty">Nothing spent yet.</div>') + '</div>';
    out += '<div class="card"><h2>' + esc(name(pid)) + '’s expenses</h2>' + (p.items.length ? '<div class="list">' + p.items.map(function (it) {
      var e = it.expense;
      return '<div class="row tap" data-exp="' + e.id + '"><div class="grow"><div class="title">' + esc(e.title || e.category) + '</div><div class="sub">' + esc(prettyDate(e.date)) + ' · ' + (e.paidBy === pid ? 'paid ' + money(e.amount, e.currency) : esc(name(e.paidBy)) + ' paid') + '</div></div>' +
        '<div class="amt num">' + thb(it.shareThb) + '<small>share</small></div></div>';
    }).join('') + '</div>' : '<div class="empty">No expenses yet.</div>') + '</div>';
    return out;
  }
  bind.me = function () {
    $$('[data-p]').forEach(function (c) { c.onclick = function () { ui.viewPerson = c.dataset.p; render(); }; });
    $$('[data-topup]').forEach(function (b) { b.onclick = function () { openTopup(b.dataset.topup); }; });
    $('#add-wallet').onclick = function () { openWallet(ui.viewPerson || S.me); };
    bindExpRows();
  };

  /* ----- Bank SMS ----- */
  function viewSms() {
    if (!B) return '<div class="card"><div class="empty">Bank SMS reading works in the Android app.</div></div>';
    var since = S.smsSince || defaultSince();
    var out = '<div class="card"><h2>Read card and bank alerts</h2>' +
      '<div class="note">The app reads debit SMS from your bank or forex card on this phone and suggests them as expenses. Messages never leave your phone.</div>' +
      '<label class="f">Show messages since<input type="date" id="sms-since" value="' + esc(since) + '"></label>' +
      '<button class="btn" id="sms-scan">' + (B.hasSms() ? 'Scan messages' : 'Allow SMS access') + '</button></div>';
    if (ui.sms) {
      var pending = ui.sms.filter(function (x) { return !S.smsHandled[x.key]; });
      out += '<div class="card"><h2>' + pending.length + ' new transaction' + (pending.length === 1 ? '' : 's') + '</h2>' + (pending.length ? '<div class="list">' + pending.map(function (x) {
        return '<div class="row"><div class="grow"><div class="title">' + esc(x.p.merchant || x.address) + '</div><div class="sub">' + esc(new Date(x.date).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })) + ' · ' + esc(x.address) + (x.p.card ? ' · ••' + esc(x.p.card) : '') + '</div></div>' +
          '<div class="amt num">' + (x.p.currency === 'USD' ? '$' + fmt(x.p.amount) : money(x.p.amount, x.p.currency)) + '</div></div>' +
          '<div class="btns" style="padding-bottom:10px"><button class="btn small secondary" data-sms-skip="' + esc(x.key) + '">Ignore</button><button class="btn small" data-sms-add="' + esc(x.key) + '">Add expense</button></div>';
      }).join('') + '</div>' : '<div class="empty">All caught up.</div>') + '</div>';
    }
    return out;
  }
  function defaultSince() { var d = new Date(Date.now() - 3 * 864e5); return d.toISOString().slice(0, 10); }
  bind.sms = function () {
    if (!B) return;
    $('#sms-since').onchange = function (e) { S.smsSince = e.target.value; save(); };
    $('#sms-scan').onclick = function () { if (B.hasSms()) scanSms(); else B.requestSms(); };
    $$('[data-sms-skip]').forEach(function (b) { b.onclick = function () { S.smsHandled[b.dataset.smsSkip] = 1; save(); render(); }; });
    $$('[data-sms-add]').forEach(function (b) {
      b.onclick = function () {
        var x = ui.sms.filter(function (s) { return s.key === b.dataset.smsAdd; })[0];
        var d = new Date(x.date); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        var amount = x.p.amount, cur = x.p.currency;
        if (cur === 'USD') { cur = 'THB'; amount = ''; toast('Dollar charge: enter the baht amount'); }
        openExpense(null, { amount: amount, currency: cur, title: x.p.merchant, date: d.toISOString().slice(0, 10), smsKey: x.key });
      };
    });
  };
  function scanSms() {
    var since = new Date((S.smsSince || defaultSince()) + 'T00:00:00').getTime();
    var raw;
    try { raw = JSON.parse(B.readSms(since) || '[]'); } catch (e) { return toast('Could not read SMS'); }
    ui.sms = [];
    raw.forEach(function (m) {
      var p = C.parseSms(m.body);
      if (p) ui.sms.push({ key: 'sms' + m.id + '-' + m.date, address: m.address || '', date: +m.date, p: p });
    });
    toast(ui.sms.length ? 'Found ' + ui.sms.length + ' card or bank transactions' : 'No debit messages found');
    render();
  }
  window.onSmsPermission = function (granted) {
    if (granted) scanSms(); else toast('SMS access was not allowed. You can still add expenses by hand.');
  };

  /* ----- More ----- */
  function viewMore() {
    return '<div class="card"><h2>Sync with friends</h2>' +
      '<div class="note">Each phone keeps its own copy. Send your sync file to the WhatsApp group; friends open it with Trip Split and everything merges. Do this every evening.</div>' +
      (S.lastSync ? '<div class="note">Last import: ' + esc(new Date(S.lastSync).toLocaleString('en-IN')) + '</div>' : '') +
      '<div class="btns"><button class="btn" id="sync-send">Send sync file</button><button class="btn secondary" id="sync-get">Import file</button></div></div>' +
      '<div class="card"><h2>Exchange rate</h2><label class="f">₹ for 1 ฿ (used for new expenses and ₹ totals)<input id="m-rate" type="number" step="0.01" inputmode="decimal" value="' + esc(rate()) + '"></label>' +
      '<button class="btn secondary" id="m-rate-save">Save rate</button></div>' +
      '<div class="card"><h2>People</h2><div class="list">' + members().map(function (m) {
        return '<div class="row">' + avatar(m.id) + '<input value="' + esc(m.name) + '" data-rename="' + m.id + '" aria-label="Name"></div>';
      }).join('') + '</div><div class="btns"><button class="btn secondary" id="m-add">Add person</button><button class="btn secondary" id="m-switch">I am not ' + esc(name(S.me)) + '</button></div></div>' +
      '<div class="card"><h2>Trip</h2><label class="f">Trip name<input id="m-trip" value="' + esc(S.tripName) + '"></label>' +
      '<button class="btn secondary" id="m-trip-save">Save name</button>' +
      '<button class="btn ghost" id="m-reset" style="color:var(--bad)">Erase all data on this phone</button></div>';
  }
  bind.more = function () {
    $('#sync-send').onclick = sendSync;
    $('#sync-get').onclick = pickSyncFile;
    $('#m-rate-save').onclick = function () {
      var r = parseFloat($('#m-rate').value);
      if (!(r > 0)) return toast('Enter a rate like 2.85');
      S.rate = { inrPerThb: r, updatedAt: Date.now() }; save(); render(); toast('Rate saved');
    };
    $$('[data-rename]').forEach(function (i) {
      i.onchange = function () { var m = S.members[i.dataset.rename]; var v = i.value.trim(); if (!v) return; m.name = v; touch(m); save(); toast('Saved'); };
    });
    $('#m-add').onclick = function () {
      var id = C.uid(); S.members[id] = touch({ id: id, name: 'New friend', order: members().length }); save(); render();
    };
    $('#m-switch').onclick = function () { S.me = null; save(); render(); };
    $('#m-trip-save').onclick = function () { S.tripName = $('#m-trip').value.trim() || S.tripName; S.tripUpdatedAt = Date.now(); save(); render(); toast('Saved'); };
    $('#m-reset').onclick = function () {
      confirmBox('Erase everything?', 'All expenses on this phone will be deleted. Friends keep their copies, so you can re-import a sync file later.', 'Erase', true).then(function (ok) {
        if (!ok) return; S = C.emptyState(); save(); ui.tab = 'home'; render();
      });
    };
  };

  /* ---------- sync ---------- */
  function sendSync() {
    var file = C.exportData(S, name(S.me));
    var json = JSON.stringify(file);
    var fname = 'tripsplit-' + (name(S.me) || 'sync').replace(/[^A-Za-z0-9]+/g, '') + '-' + today() + '.json';
    if (B) B.shareFile(fname, json);
    else { try { navigator.clipboard.writeText(json); toast('Sync data copied'); } catch (e) { toast('Sharing works in the Android app'); } }
  }
  function pickSyncFile() {
    if (B) return B.pickFile();
    var i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json';
    i.onchange = function () { var f = i.files[0]; if (!f) return; f.text().then(window.onSyncFile); };
    i.click();
  }
  window.onSyncFile = function (text) {
    try {
      var file = JSON.parse(text);
      var r = C.mergeInto(S, file);
      S.lastSync = Date.now(); save();
      toast(r.added || r.updated ? 'Synced from ' + (file.from || 'a friend') + ': ' + r.added + ' new, ' + r.updated + ' updated' : 'Already up to date');
      render();
    } catch (e) { toast(e.message && e.message.indexOf('Trip Split') >= 0 ? e.message : 'That file is not a Trip Split sync file.'); }
  };
  function shareText(t) {
    if (B) B.shareText(t);
    else { try { navigator.clipboard.writeText(t); toast('Copied'); } catch (e) { toast(t); } }
  }

  /* ---------- sheets ---------- */
  function openSheet(html, onBind) {
    var old = $('#scrim'); if (old) old.remove();
    ui.sheet = true;
    var sc = document.createElement('div'); sc.className = 'scrim'; sc.id = 'scrim';
    sc.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><div class="handle"></div>' + html + '</div>';
    document.body.appendChild(sc);
    sc.addEventListener('click', function (e) { if (e.target === sc) closeSheet(); });
    onBind(sc);
  }
  function closeSheet() { ui.sheet = null; var s = $('#scrim'); if (s) s.remove(); }
  function closeAndRender() { ui.sheet = null; var s = $('#scrim'); if (s) s.remove(); render(); }
  window.onBack = function () {
    if ($('.dialog')) { $('.dialog').remove(); return true; }
    if ($('#scrim')) { closeSheet(); return true; }
    if (ui.tab !== 'home' && members().length && S.me) { ui.tab = 'home'; render(); return true; }
    return false;
  };

  /* ----- Add / edit expense ----- */
  function openExpense(existing, prefill) {
    var e = existing ? JSON.parse(JSON.stringify(existing)) : {
      id: null, title: '', amount: '', currency: 'THB', category: 'Food', paidBy: S.me, walletId: null,
      split: { mode: 'equal', members: members().map(function (m) { return m.id; }) }, date: today()
    };
    if (prefill) Object.keys(prefill).forEach(function (k) { e[k] = prefill[k]; });
    if (e.split.mode === 'exact') e.exact = e.split.amounts; else e.exact = {};
    var mode = e.split.mode;
    var chosen = {}; (e.split.members || Object.keys(e.split.amounts || {})).forEach(function (id) { chosen[id] = true; });

    function walletOptions() {
      var ws = C.live(S.wallets).filter(function (w) { return w.memberId === e.paidBy && w.currency === e.currency; });
      return '<option value="">Not tracked</option>' + ws.map(function (w) { return '<option value="' + w.id + '"' + (w.id === e.walletId ? ' selected' : '') + '>' + esc(w.name) + '</option>'; }).join('');
    }
    function splitHtml() {
      if (mode === 'exact') {
        return members().map(function (m) {
          return '<div class="split-row"><div class="row">' + avatar(m.id) + '<span class="title">' + esc(m.name) + '</span></div>' +
            '<input type="number" inputmode="decimal" step="0.01" data-exact="' + m.id + '" value="' + esc(e.exact[m.id] || '') + '" placeholder="0" aria-label="' + esc(m.name) + ' amount"></div>';
        }).join('') + '<div class="remaining num" id="remaining"></div>';
      }
      return '<div class="chips">' + members().map(function (m) {
        return '<button class="chip" data-who="' + m.id + '" aria-pressed="' + !!chosen[m.id] + '">' + esc(m.name) + '</button>';
      }).join('') + '</div><div class="note num" id="per-head"></div>';
    }
    var html = '<h3>' + (existing ? 'Edit expense' : 'Add expense') + '</h3>' +
      '<div class="big-amt"><input id="e-amt" type="number" inputmode="decimal" step="0.01" placeholder="0" value="' + esc(e.amount) + '" aria-label="Amount">' +
      '<div class="seg"><button data-cur="THB" aria-pressed="' + (e.currency === 'THB') + '">฿</button><button data-cur="INR" aria-pressed="' + (e.currency === 'INR') + '">₹</button></div></div>' +
      '<div class="note num" id="conv"></div>' +
      '<label class="f">What was it?<input id="e-title" value="' + esc(e.title) + '" placeholder="Hotel in Pattaya, dinner, Grab…"></label>' +
      '<div class="chips" id="cats">' + CATS.map(function (c) { return '<button class="chip" data-cat="' + c + '" aria-pressed="' + (e.category === c) + '">' + c + '</button>'; }).join('') + '</div>' +
      '<div class="grid2"><label class="f">Paid by<select id="e-paid">' + members().map(function (m) { return '<option value="' + m.id + '"' + (m.id === e.paidBy ? ' selected' : '') + '>' + esc(m.name) + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">Paid from<select id="e-wallet">' + walletOptions() + '</select></label></div>' +
      '<div class="row"><div class="grow" style="font-weight:600">Split</div><div class="seg"><button data-mode="equal" aria-pressed="' + (mode === 'equal') + '" style="padding:8px 12px">Equally</button><button data-mode="exact" aria-pressed="' + (mode === 'exact') + '" style="padding:8px 12px">Exact</button></div></div>' +
      '<div class="chips"><button class="chip" id="q-all">Everyone</button><button class="chip" id="q-me">Just the payer</button></div>' +
      '<div id="split">' + splitHtml() + '</div>' +
      '<label class="f">Date<input id="e-date" type="date" value="' + esc(e.date) + '"></label>' +
      '<div class="btns">' + (existing ? '<button class="btn danger" id="e-del">Delete</button>' : '<button class="btn secondary" id="e-cancel">Cancel</button>') + '<button class="btn" id="e-save">Save</button></div>';

    openSheet(html, function (sc) {
      function amt() { return parseFloat($('#e-amt', sc).value) || 0; }
      function refresh() {
        var a = amt(), r = existing ? (existing.rate || rate()) : rate();
        $('#conv', sc).textContent = a ? (e.currency === 'THB' ? '≈ ' + inr(a * r) : '≈ ' + thb(a / r)) + ' at ₹' + fmt(r, 2) + '/฿' : '';
        var ph = $('#per-head', sc), rem = $('#remaining', sc);
        if (ph) {
          var n = Object.keys(chosen).filter(function (k) { return chosen[k]; }).length;
          ph.textContent = n ? money(a / n, e.currency) + ' each · ' + n + ' people' : 'Pick who shares this';
        }
        if (rem) {
          var sum = $$('[data-exact]', sc).reduce(function (s, i) { return s + (parseFloat(i.value) || 0); }, 0);
          var left = Math.round((a - sum) * 100) / 100;
          rem.textContent = left === 0 ? 'Adds up ✓' : (left > 0 ? money(left, e.currency) + ' left to assign' : money(-left, e.currency) + ' too much');
          rem.style.color = left === 0 ? 'var(--good)' : 'var(--bad)';
        }
      }
      function bindSplit() {
        $$('[data-who]', sc).forEach(function (c) {
          c.onclick = function () { chosen[c.dataset.who] = !chosen[c.dataset.who]; c.setAttribute('aria-pressed', !!chosen[c.dataset.who]); refresh(); };
        });
        $$('[data-exact]', sc).forEach(function (i) { i.oninput = function () { e.exact[i.dataset.exact] = i.value; refresh(); }; });
        refresh();
      }
      function redrawSplit() { $('#split', sc).innerHTML = splitHtml(); bindSplit(); }
      $('#e-amt', sc).oninput = refresh;
      $$('[data-cur]', sc).forEach(function (b) {
        b.onclick = function () {
          e.currency = b.dataset.cur; e.walletId = null;
          $$('[data-cur]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
          $('#e-wallet', sc).innerHTML = walletOptions(); refresh();
        };
      });
      $$('[data-cat]', sc).forEach(function (b) {
        b.onclick = function () { e.category = b.dataset.cat; $$('[data-cat]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); };
      });
      $('#e-paid', sc).onchange = function (ev) { e.paidBy = ev.target.value; e.walletId = null; $('#e-wallet', sc).innerHTML = walletOptions(); };
      $('#e-wallet', sc).onchange = function (ev) { e.walletId = ev.target.value || null; };
      $$('[data-mode]', sc).forEach(function (b) {
        b.onclick = function () {
          mode = b.dataset.mode; $$('[data-mode]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
          if (mode === 'exact' && !Object.keys(e.exact).some(function (k) { return e.exact[k]; })) {
            var ids = Object.keys(chosen).filter(function (k) { return chosen[k]; }), a = amt();
            if (ids.length && a) ids.forEach(function (id) { e.exact[id] = Math.round(a / ids.length * 100) / 100; });
          }
          redrawSplit();
        };
      });
      $('#q-all', sc).onclick = function () {
        mode = 'equal'; chosen = {}; members().forEach(function (m) { chosen[m.id] = true; });
        $$('[data-mode]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.mode === 'equal'); }); redrawSplit();
      };
      $('#q-me', sc).onclick = function () {
        mode = 'equal'; chosen = {}; chosen[$('#e-paid', sc).value] = true;
        $$('[data-mode]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x.dataset.mode === 'equal'); }); redrawSplit();
      };
      bindSplit();
      var cancel = $('#e-cancel', sc); if (cancel) cancel.onclick = closeSheet;
      var del = $('#e-del', sc);
      if (del) del.onclick = function () {
        confirmBox('Delete expense?', 'It will be removed for everyone after the next sync.', 'Delete', true).then(function (ok) {
          if (!ok) return; var rec = S.expenses[existing.id]; rec.deleted = true; touch(rec); save(); closeAndRender(); toast('Deleted');
        });
      };
      $('#e-save', sc).onclick = function () {
        var a = amt();
        if (!(a > 0)) return toast('Enter an amount');
        var split;
        if (mode === 'exact') {
          var amounts = {}, sum = 0;
          Object.keys(e.exact).forEach(function (k) { var v = parseFloat(e.exact[k]) || 0; if (v > 0 && S.members[k]) { amounts[k] = v; sum += v; } });
          if (Math.abs(sum - a) > 0.009) return toast('Exact amounts must add up to ' + money(a, e.currency));
          split = { mode: 'exact', amounts: amounts };
        } else {
          var ids = Object.keys(chosen).filter(function (k) { return chosen[k] && S.members[k]; });
          if (!ids.length) return toast('Pick at least one person');
          split = { mode: 'equal', members: ids };
        }
        var rec = existing ? S.expenses[existing.id] : { id: C.uid(), createdAt: Date.now(), createdBy: S.me, rate: rate() };
        rec.title = $('#e-title', sc).value.trim();
        rec.amount = a; rec.currency = e.currency; rec.category = e.category; rec.paidBy = $('#e-paid', sc).value;
        rec.walletId = e.walletId || null; rec.split = split; rec.date = $('#e-date', sc).value || today();
        if (e.smsKey) { rec.smsKey = e.smsKey; S.smsHandled[e.smsKey] = 1; }
        if (!rec.rate) rec.rate = rate();
        touch(rec); S.expenses[rec.id] = rec; save(); closeAndRender();
        toast(existing ? 'Updated' : 'Added');
      };
      if (!existing && !prefill) setTimeout(function () { $('#e-amt', sc).focus(); }, 150);
    });
  }

  /* ----- Wallet + top-up ----- */
  function openWallet(memberId) {
    openSheet('<h3>Add card or cash for ' + esc(name(memberId)) + '</h3>' +
      '<label class="f">Name<input id="w-name" placeholder="Niyo forex card, cash baht, HDFC credit card"></label>' +
      '<div class="row"><div class="grow note">Currency it spends in</div><div class="seg"><button data-wc="THB" aria-pressed="true" style="padding:8px 14px">฿ Baht</button><button data-wc="INR" aria-pressed="false" style="padding:8px 14px">₹ Rupee</button></div></div>' +
      '<div class="note">Baht cards and cash: load money in rupees and the app tracks what is left. Rupee cards: the app tracks total spent.</div>' +
      '<div class="btns"><button class="btn secondary" id="w-cancel">Cancel</button><button class="btn" id="w-save">Add</button></div>', function (sc) {
      var cur = 'THB';
      $$('[data-wc]', sc).forEach(function (b) { b.onclick = function () { cur = b.dataset.wc; $$('[data-wc]', sc).forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); }; });
      $('#w-cancel', sc).onclick = closeSheet;
      $('#w-save', sc).onclick = function () {
        var n = $('#w-name', sc).value.trim(); if (!n) return toast('Give it a name');
        var id = C.uid(); S.wallets[id] = touch({ id: id, memberId: memberId, name: n, currency: cur }); save();
        if (cur === 'THB') { ui.sheet = null; render(); openTopup(id); } else closeAndRender();
      };
      setTimeout(function () { $('#w-name', sc).focus(); }, 150);
    });
  }
  function openTopup(walletId) {
    var w = S.wallets[walletId];
    openSheet('<h3>Load ' + esc(w.name) + '</h3>' +
      '<div class="grid2"><label class="f">You paid (₹)<input id="t-inr" type="number" inputmode="decimal" placeholder="30000"></label>' +
      '<label class="f">You got (฿)<input id="t-thb" type="number" inputmode="decimal" placeholder="10500"></label></div>' +
      '<div class="note num" id="t-rate">Enter either amount. The other fills in at ₹' + fmt(rate(), 2) + '/฿; change it to match your card or exchange counter.</div>' +
      '<div class="btns"><button class="btn secondary" id="t-cancel">Cancel</button><button class="btn" id="t-save">Save</button></div>', function (sc) {
      var typedInr = false, typedThb = false;
      var ii = $('#t-inr', sc), tt = $('#t-thb', sc);
      function showRate() {
        var a = parseFloat(ii.value), b = parseFloat(tt.value);
        if (a > 0 && b > 0) $('#t-rate', sc).textContent = 'Effective rate ₹' + fmt(a / b, 3) + ' per ฿';
      }
      ii.oninput = function () { typedInr = true; if (!typedThb) tt.value = ii.value ? Math.round(parseFloat(ii.value) / rate() * 100) / 100 : ''; showRate(); };
      tt.oninput = function () { typedThb = true; if (!typedInr) ii.value = tt.value ? Math.round(parseFloat(tt.value) * rate()) : ''; showRate(); };
      $('#t-cancel', sc).onclick = closeAndRender;
      $('#t-save', sc).onclick = function () {
        var a = parseFloat(ii.value), b = parseFloat(tt.value);
        if (!(a > 0) || !(b > 0)) return toast('Enter both amounts');
        var id = C.uid(); S.topups[id] = touch({ id: id, walletId: walletId, inr: a, thb: b, date: today() }); save(); closeAndRender(); toast('Loaded ' + thb(b));
      };
      setTimeout(function () { ii.focus(); }, 150);
    });
  }

  render();
})();
