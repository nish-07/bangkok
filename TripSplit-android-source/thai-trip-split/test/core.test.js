const assert = require('assert');
const C = require('../app/src/main/assets/core.js');

function mk() {
  const s = C.emptyState();
  ['a', 'b', 'c', 'd', 'e'].forEach((id, i) => s.members[id] = { id, name: 'P' + i, updatedAt: 1 });
  return s;
}
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }

t('hotel split equally among 5', () => {
  const s = mk();
  s.expenses.x = { id: 'x', amount: 10000, currency: 'THB', rate: 2.85, paidBy: 'a', split: { mode: 'equal', members: ['a', 'b', 'c', 'd', 'e'] }, updatedAt: 1 };
  const b = C.balances(s);
  assert.strictEqual(b.a, 800000); // paid 10000, owes 2000 -> +8000.00
  ['b', 'c', 'd', 'e'].forEach(id => assert.strictEqual(b[id], -200000));
  const st = C.settleUp(s);
  assert.strictEqual(st.length, 4);
  st.forEach(p => { assert.strictEqual(p.to, 'a'); assert.strictEqual(p.amountThb, 2000); });
});

t('uneven rounding sums to total', () => {
  const s = mk();
  s.expenses.x = { id: 'x', amount: 100, currency: 'THB', rate: 2.85, paidBy: 'b', split: { mode: 'equal', members: ['a', 'b', 'c'] }, updatedAt: 1 };
  const sh = C.sharesThbCents(s.expenses.x);
  assert.strictEqual(Object.values(sh).reduce((a, c) => a + c, 0), 10000);
  const b = C.balances(s);
  assert.strictEqual(Object.values(b).reduce((a, c) => a + c, 0), 0);
});

t('INR expense converts at its rate', () => {
  const s = mk();
  s.expenses.x = { id: 'x', amount: 2850, currency: 'INR', rate: 2.85, paidBy: 'a', split: { mode: 'equal', members: ['a', 'b'] }, updatedAt: 1 };
  assert.strictEqual(C.expenseThbCents(s.expenses.x), 100000);
  assert.strictEqual(C.balances(s).b, -50000);
});

t('exact split and personal expense', () => {
  const s = mk();
  s.expenses.x = { id: 'x', amount: 900, currency: 'THB', rate: 2.85, paidBy: 'c', split: { mode: 'exact', amounts: { a: 300, c: 600 } }, updatedAt: 1 };
  s.expenses.y = { id: 'y', amount: 250, currency: 'THB', rate: 2.85, paidBy: 'd', split: { mode: 'equal', members: ['d'] }, updatedAt: 1 };
  const b = C.balances(s);
  assert.strictEqual(b.a, -30000); assert.strictEqual(b.c, 30000); assert.strictEqual(b.d, 0);
  const p = C.personStats(s, 'd');
  assert.strictEqual(p.spentThb, 250); assert.strictEqual(p.netThb, 0);
});

t('settlement clears debt; deleted expense ignored', () => {
  const s = mk();
  s.expenses.x = { id: 'x', amount: 1000, currency: 'THB', rate: 2.85, paidBy: 'a', split: { mode: 'equal', members: ['a', 'b'] }, updatedAt: 1 };
  s.expenses.z = { id: 'z', amount: 99999, currency: 'THB', rate: 2.85, paidBy: 'e', split: { mode: 'equal', members: ['a', 'b'] }, updatedAt: 1, deleted: true };
  s.settlements.q = { id: 'q', from: 'b', to: 'a', amountThb: 500, updatedAt: 1 };
  assert.deepStrictEqual(C.settleUp(s), []);
  assert.strictEqual(C.groupTotalThb(s), 1000);
});

t('multi-payer settle-up totals match', () => {
  const s = mk();
  const all = ['a', 'b', 'c', 'd', 'e'];
  s.expenses.h = { id: 'h', amount: 12000, currency: 'THB', rate: 2.85, paidBy: 'a', split: { mode: 'equal', members: all }, updatedAt: 1 };
  s.expenses.f = { id: 'f', amount: 3500, currency: 'THB', rate: 2.85, paidBy: 'b', split: { mode: 'equal', members: all }, updatedAt: 1 };
  s.expenses.t = { id: 't', amount: 1800, currency: 'THB', rate: 2.85, paidBy: 'c', split: { mode: 'equal', members: ['c', 'd', 'e'] }, updatedAt: 1 };
  const st = C.settleUp(s);
  st.forEach(p => s.settlements[p.from + p.to] = { id: p.from + p.to, from: p.from, to: p.to, amountThb: p.amountThb, updatedAt: 1 });
  const b = C.balances(s);
  Object.values(b).forEach(v => assert.ok(Math.abs(v) <= 50, 'residual ' + v));
  assert.ok(st.length <= 4);
});

t('wallet loaded INR to THB and spent', () => {
  const s = mk();
  s.wallets.w = { id: 'w', memberId: 'a', name: 'Forex card', currency: 'THB', updatedAt: 1 };
  s.topups.t1 = { id: 't1', walletId: 'w', inr: 28500, thb: 10000, updatedAt: 1 };
  s.expenses.x = { id: 'x', amount: 1200, currency: 'THB', rate: 2.85, paidBy: 'a', walletId: 'w', split: { mode: 'equal', members: ['a'] }, updatedAt: 1 };
  const w = C.walletStats(s, 'w');
  assert.strictEqual(w.balance, 8800); assert.strictEqual(w.effectiveRate, 2.85);
});

t('sync merge: newer wins, new added, tombstones travel', () => {
  const A = mk(), B = mk();
  A.expenses.x = { id: 'x', title: 'old', amount: 100, currency: 'THB', rate: 2.85, paidBy: 'a', split: { mode: 'equal', members: ['a'] }, updatedAt: 5 };
  B.expenses.x = { ...A.expenses.x, title: 'new', updatedAt: 9 };
  B.expenses.y = { id: 'y', amount: 50, currency: 'THB', rate: 2.85, paidBy: 'b', split: { mode: 'equal', members: ['b'] }, updatedAt: 3 };
  B.me = 'b';
  const file = JSON.parse(JSON.stringify(C.exportData(B, 'phone B')));
  assert.strictEqual(file.data.me, undefined);
  const r = C.mergeInto(A, file);
  assert.deepStrictEqual(r, { added: 1, updated: 1 });
  assert.strictEqual(A.expenses.x.title, 'new');
  // merge again is a no-op
  assert.deepStrictEqual(C.mergeInto(A, file), { added: 0, updated: 0 });
  // deletion propagates
  B.expenses.y = { ...B.expenses.y, deleted: true, updatedAt: 20 };
  C.mergeInto(A, C.exportData(B));
  assert.ok(A.expenses.y.deleted);
  assert.throws(() => C.mergeInto(A, { foo: 1 }));
});

const sms = [
  ['Rs.2,500.00 spent on HDFC Bank Card xx1234 at SWIGGY on 2026-12-05:20:11:02. Not you? Call 1800...', { amount: 2500, currency: 'INR', merchant: 'SWIGGY', card: '1234' }],
  ['THB 1,240.00 spent on your Niyo Global card ending 4321 at 7-ELEVEN PATTAYA on 06-Dec-26.', { amount: 1240, currency: 'THB', merchant: '7-ELEVEN PATTAYA', card: '4321' }],
  ['Dear Customer, INR 450.00 debited from A/c XX5678 on 01-12-26 to VPA zomato@icici. UPI Ref 12345. -SBI', { amount: 450, currency: 'INR', merchant: 'zomato@icici', card: '5678' }],
  ['Your ICICI Forex card XX9012 has been used for THB3500.00 at TERMINAL 21 BANGKOK', { amount: 3500, currency: 'THB', merchant: 'TERMINAL 21 BANGKOK', card: '9012' }],
  ['ATM withdrawal of THB 5,000 from card xx1111 at KRUNGSRI ATM', { amount: 5000, currency: 'THB', merchant: 'KRUNGSRI ATM', card: '1111' }]
];
t('bank SMS parsing picks amount, currency, merchant, card', () => {
  sms.forEach(([body, exp]) => {
    const p = C.parseSms(body);
    assert.ok(p, 'no parse: ' + body);
    assert.deepStrictEqual(p, exp, body);
  });
});
t('bank SMS parsing ignores OTP, credits, reminders', () => {
  [
    '123456 is your OTP for txn of INR 2000 at AMAZON. Do not share.',
    'INR 5,000.00 credited to your A/c XX1234 on 01-12-26.',
    'Your card bill of Rs 12,000 is due on 15-12-26. Minimum amount Rs 600.',
    'Rs 300 will be debited from your account for autopay',
    'Txn of INR 200 at UBER has failed.'
  ].forEach(b => assert.strictEqual(C.parseSms(b), null, b));
});

console.log(`\n${n} tests passed`);
