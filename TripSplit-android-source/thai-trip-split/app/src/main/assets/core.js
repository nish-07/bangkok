/* Trip Split core logic: pure functions, no DOM. Works in the app and in Node tests. */
(function (root) {
  'use strict';

  var COLLECTIONS = ['members', 'wallets', 'topups', 'expenses', 'settlements'];

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  function now() { return Date.now(); }

  function emptyState() {
    return {
      v: 1,
      tripName: '',
      tripUpdatedAt: 0,
      rate: { inrPerThb: 2.85, updatedAt: 0 },
      members: {}, wallets: {}, topups: {}, expenses: {}, settlements: {},
      // local-only fields (never exported)
      me: null,
      smsHandled: {},
      smsSince: null,
      lastSync: null
    };
  }

  function live(coll) {
    return Object.keys(coll || {}).map(function (k) { return coll[k]; })
      .filter(function (r) { return r && !r.deleted; });
  }

  function cents(x) { return Math.round((Number(x) || 0) * 100); }
  function fromCents(c) { return Math.round(c) / 100; }

  /* Convert an amount to THB. rate = INR per 1 THB. */
  function toThb(amount, currency, rate) {
    amount = Number(amount) || 0;
    if (currency === 'INR') return rate > 0 ? amount / rate : 0;
    return amount;
  }

  /* Split an integer number of cents equally; remainder goes to the first members. */
  function splitEqualCents(totalCents, ids) {
    var out = {};
    if (!ids.length) return out;
    var sign = totalCents < 0 ? -1 : 1;
    var abs = Math.abs(totalCents);
    var base = Math.floor(abs / ids.length);
    var rem = abs - base * ids.length;
    ids.forEach(function (id, i) { out[id] = sign * (base + (i < rem ? 1 : 0)); });
    return out;
  }

  /* Each member's share of an expense, in THB cents. */
  function sharesThbCents(exp) {
    var totalThbCents = cents(toThb(exp.amount, exp.currency, exp.rate));
    var split = exp.split || { mode: 'equal', members: [] };
    if (split.mode === 'exact') {
      var ids = Object.keys(split.amounts || {}).filter(function (id) { return Number(split.amounts[id]) > 0; });
      var out = {};
      var assigned = 0;
      ids.forEach(function (id, i) {
        var c;
        if (i === ids.length - 1) {
          // last member absorbs rounding drift from currency conversion
          var rawSum = ids.reduce(function (s, k) { return s + (Number(split.amounts[k]) || 0); }, 0);
          var rawTotalThb = cents(toThb(rawSum, exp.currency, exp.rate));
          c = rawTotalThb - assigned;
        } else {
          c = cents(toThb(split.amounts[id], exp.currency, exp.rate));
        }
        assigned += c;
        out[id] = c;
      });
      return out;
    }
    var members = (split.members || []).slice().sort();
    return splitEqualCents(totalThbCents, members);
  }

  function expenseThbCents(exp) {
    if (exp.split && exp.split.mode === 'exact') {
      var s = sharesThbCents(exp);
      return Object.keys(s).reduce(function (a, k) { return a + s[k]; }, 0);
    }
    return cents(toThb(exp.amount, exp.currency, exp.rate));
  }

  /* Net balance per member in THB cents. Positive = others owe them. */
  function balances(state) {
    var net = {};
    live(state.members).forEach(function (m) { net[m.id] = 0; });
    live(state.expenses).forEach(function (e) {
      var shares = sharesThbCents(e);
      var paid = Object.keys(shares).reduce(function (a, k) { return a + shares[k]; }, 0);
      if (net[e.paidBy] === undefined) net[e.paidBy] = 0;
      net[e.paidBy] += paid;
      Object.keys(shares).forEach(function (id) {
        if (net[id] === undefined) net[id] = 0;
        net[id] -= shares[id];
      });
    });
    live(state.settlements).forEach(function (s) {
      var c = cents(s.amountThb);
      if (net[s.from] === undefined) net[s.from] = 0;
      if (net[s.to] === undefined) net[s.to] = 0;
      net[s.from] += c;
      net[s.to] -= c;
    });
    return net;
  }

  /* Fewest-ish payments to settle everyone (greedy largest debtor -> largest creditor). */
  function settleUp(state) {
    var net = balances(state);
    var debtors = [], creditors = [];
    Object.keys(net).forEach(function (id) {
      if (net[id] < -50) debtors.push({ id: id, c: -net[id] });
      else if (net[id] > 50) creditors.push({ id: id, c: net[id] });
    });
    var out = [];
    while (debtors.length && creditors.length) {
      debtors.sort(function (a, b) { return b.c - a.c; });
      creditors.sort(function (a, b) { return b.c - a.c; });
      var d = debtors[0], cr = creditors[0];
      var amt = Math.min(d.c, cr.c);
      out.push({ from: d.id, to: cr.id, amountThb: fromCents(amt) });
      d.c -= amt; cr.c -= amt;
      if (d.c <= 50) debtors.shift();
      if (cr.c <= 50) creditors.shift();
    }
    return out;
  }

  /* Individual tracker for one member. */
  function personStats(state, memberId) {
    var shareC = 0, paidC = 0, byCat = {}, items = [];
    live(state.expenses).forEach(function (e) {
      var shares = sharesThbCents(e);
      var mine = shares[memberId] || 0;
      if (e.paidBy === memberId) paidC += Object.keys(shares).reduce(function (a, k) { return a + shares[k]; }, 0);
      if (mine) {
        shareC += mine;
        var cat = e.category || 'Other';
        byCat[cat] = (byCat[cat] || 0) + mine;
      }
      if (mine || e.paidBy === memberId) items.push({ expense: e, shareThb: fromCents(mine) });
    });
    items.sort(function (a, b) { return (b.expense.date || '').localeCompare(a.expense.date || '') || b.expense.updatedAt - a.expense.updatedAt; });
    var cats = Object.keys(byCat).map(function (k) { return { category: k, thb: fromCents(byCat[k]) }; })
      .sort(function (a, b) { return b.thb - a.thb; });
    var net = balances(state)[memberId] || 0;
    return {
      spentThb: fromCents(shareC),
      paidThb: fromCents(paidC),
      netThb: fromCents(net),
      categories: cats,
      items: items,
      wallets: live(state.wallets).filter(function (w) { return w.memberId === memberId; })
        .map(function (w) { return walletStats(state, w.id); })
    };
  }

  function walletStats(state, walletId) {
    var w = state.wallets[walletId];
    var loadedInr = 0, loadedThb = 0, spent = 0;
    live(state.topups).forEach(function (t) {
      if (t.walletId !== walletId) return;
      loadedInr += Number(t.inr) || 0;
      loadedThb += Number(t.thb) || 0;
    });
    live(state.expenses).forEach(function (e) {
      if (e.walletId !== walletId) return;
      spent += Number(e.amount) || 0; // expenses from a wallet are in the wallet's currency
    });
    var loaded = w.currency === 'INR' ? loadedInr : loadedThb;
    return {
      wallet: w,
      loadedInr: round2(loadedInr),
      loadedThb: round2(loadedThb),
      spent: round2(spent),
      balance: round2(loaded - spent),
      effectiveRate: loadedThb > 0 ? round4(loadedInr / loadedThb) : null
    };
  }

  function round2(x) { return Math.round(x * 100) / 100; }
  function round4(x) { return Math.round(x * 10000) / 10000; }

  function groupTotalThb(state) {
    return fromCents(live(state.expenses).reduce(function (a, e) { return a + expenseThbCents(e); }, 0));
  }

  /* ---------- Sync ---------- */

  function exportData(state, deviceLabel) {
    var data = { tripName: state.tripName, tripUpdatedAt: state.tripUpdatedAt, rate: state.rate };
    COLLECTIONS.forEach(function (c) { data[c] = state[c]; });
    return { app: 'tripsplit', v: 1, exportedAt: now(), from: deviceLabel || '', data: data };
  }

  /* Merge an exported file into state. Newest updatedAt wins per record. Returns a summary. */
  function mergeInto(state, file) {
    if (!file || file.app !== 'tripsplit' || !file.data) throw new Error('This is not a Trip Split sync file.');
    var d = file.data, added = 0, updated = 0;
    COLLECTIONS.forEach(function (c) {
      var incoming = d[c] || {};
      state[c] = state[c] || {};
      Object.keys(incoming).forEach(function (id) {
        var rec = incoming[id];
        if (!rec || typeof rec !== 'object' || rec.id !== id) return;
        var cur = state[c][id];
        if (!cur) { state[c][id] = rec; added++; }
        else if ((rec.updatedAt || 0) > (cur.updatedAt || 0)) { state[c][id] = rec; updated++; }
      });
    });
    if ((d.tripUpdatedAt || 0) > (state.tripUpdatedAt || 0)) {
      state.tripName = d.tripName; state.tripUpdatedAt = d.tripUpdatedAt;
    }
    if (d.rate && (d.rate.updatedAt || 0) > ((state.rate && state.rate.updatedAt) || 0)) state.rate = d.rate;
    return { added: added, updated: updated };
  }

  /* ---------- Bank SMS parsing ---------- */

  var CUR_RE = /(INR|Rs\.?|₹|THB|฿|USD|\$)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
  var CUR_AFTER_RE = /([0-9][0-9,]*(?:\.[0-9]{1,2})?)\s?(INR|THB|Baht)\b/i;
  var DEBIT_RE = /\b(debited|spent|spend|purchase|purchased|paid|withdrawn|withdrawal|used|txn of|transaction of|charged)\b/i;
  var SKIP_RE = /\b(otp|one[- ]time password|verification code|will be debited|is due|due date|min(imum)? amt|minimum amount|statement|request(ed)? (money|payment)|collect request|has requested|reversed|refund(ed)?|failed|declined|unsuccessful|cashback|reward points?|offer|emi)\b/i;
  var CREDIT_ONLY_RE = /\b(credited|received|deposited)\b/i;

  function normCurrency(s) {
    s = (s || '').toLowerCase();
    if (s === 'thb' || s === '฿' || s === 'baht') return 'THB';
    if (s === 'inr' || s.indexOf('rs') === 0 || s === '₹') return 'INR';
    if (s === 'usd' || s === '$') return 'USD';
    return null;
  }

  function cleanMerchant(m) {
    if (!m) return '';
    m = m.replace(/\s+/g, ' ').trim().replace(/[.,;:-]+$/, '');
    if (/^(your|a\/c|ac|account|card|upi|vpa)\b/i.test(m)) return '';
    return m.slice(0, 40);
  }

  function parseSms(body) {
    if (!body) return null;
    var text = String(body).replace(/\s+/g, ' ');
    if (SKIP_RE.test(text)) return null;
    var isDebit = DEBIT_RE.test(text);
    if (!isDebit) return null;
    if (CREDIT_ONLY_RE.test(text) && !/\b(debited|spent|withdrawn|purchase)\b/i.test(text)) return null;

    var amount = null, currency = null, m = text.match(CUR_RE);
    if (m) { currency = normCurrency(m[1]); amount = parseFloat(m[2].replace(/,/g, '')); }
    else {
      m = text.match(CUR_AFTER_RE);
      if (m) { amount = parseFloat(m[1].replace(/,/g, '')); currency = normCurrency(m[2]); }
    }
    if (!amount || !(amount > 0) || !currency) return null;

    var merchant = '';
    var stop = '(?=\\s+(?:on|at|for|via|ref|refno|txn|using|with|avl|avbl|bal|balance|from|dated|info)\\b|[.,;(]|$)';
    var patterns = [
      new RegExp('\\bat\\s+([A-Za-z0-9&*@_\'\\-. ]{2,40}?)' + stop, 'i'),
      new RegExp('\\bto\\s+(?:VPA\\s+)?([A-Za-z0-9&*@_\'\\-. ]{2,40}?)' + stop, 'i'),
      new RegExp('\\b(?:Info|Merchant)\\s*:?\\s*([A-Za-z0-9&*@_\'\\-. ]{2,40}?)' + stop, 'i')
    ];
    for (var i = 0; i < patterns.length && !merchant; i++) {
      var mm = text.match(patterns[i]);
      if (mm) merchant = cleanMerchant(mm[1]);
    }

    var card = '';
    var cm = text.match(/(?:card|a\/c|ac|acct|account)\s*(?:no\.?\s*)?(?:ending\s*(?:with|in)?\s*)?[xX*]+\s?(\d{3,4})/i) ||
             text.match(/\bending\s*(?:with|in)?\s*[xX*]*(\d{3,4})\b/i) ||
             text.match(/[xX*]{2,}(\d{3,4})/);
    if (cm) card = cm[1];

    return { amount: amount, currency: currency, merchant: merchant, card: card };
  }

  var api = {
    COLLECTIONS: COLLECTIONS, uid: uid, emptyState: emptyState, live: live, toThb: toThb,
    sharesThbCents: sharesThbCents, expenseThbCents: expenseThbCents, balances: balances,
    settleUp: settleUp, personStats: personStats, walletStats: walletStats,
    groupTotalThb: groupTotalThb, exportData: exportData, mergeInto: mergeInto,
    parseSms: parseSms, cents: cents, fromCents: fromCents
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Core = api;
})(this);
