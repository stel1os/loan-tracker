// Tests for the figures the screens show (src/model.js, ASTRO-137).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { bundleToRecords } from '../src/records.js';
import { computeAll, thisMonth, overdueAll, annualSchedule, budgetState, fixedEndMonth, dueParts } from '../src/model.js';

const bundle = JSON.parse(fs.readFileSync(new URL('./fixtures/loan-a-95k-multi-lump.json', import.meta.url), 'utf8'));
const data = bundleToRecords(bundle);

test('each loan gets its outstanding balance, payoff dates and next payment', () => {
  const [v] = computeAll(data);
  assert.equal(v.label, 'Loan');
  assert.ok(v.outstanding < 95000 && v.outstanding > 0);
  assert.ok(v.payoffMonth <= v.basePayoff, 'extras never make payoff later');
  assert.ok(v.interestSaved >= 0);
  assert.ok(v.next && v.next.inst > 0);
});

test('a paid lump is not due again; the instalment of that month still is', () => {
  assert.deepEqual(dueParts({ inst: 500, lump: 1000, lumpPaid: true, confirmed: false }), { inst: 500, lump: 0 });
  assert.deepEqual(dueParts({ inst: 500, lump: 1000, confirmed: true }), { inst: 0, lump: 0 });
  assert.deepEqual(dueParts({ inst: 500, lump: 0, confirmed: false }), { inst: 500, lump: 0 });
});

test('this month splits into paid and due', () => {
  const views = [{ label: 'A', color: '#000', sched: [{ month: '2026-12', inst: 500, lump: 1000, lumpPaid: true, confirmed: false }] }];
  const m = thisMonth(views, '2026-12');
  assert.equal(m.due, 500);
  assert.equal(m.paid, 1000);
});

test('overdue lists only loans with ended, unpaid months', () => {
  const views = [
    { label: 'A', color: '#000', sched: [{ month: '2026-10', confirmed: false }, { month: '2026-11', confirmed: true }] },
    { label: 'B', color: '#111', sched: [{ month: '2026-10', confirmed: true }] },
  ];
  const od = overdueAll(views, '2026-12');
  assert.equal(od.length, 1);
  assert.deepEqual(od[0].months, ['2026-10']);
});

test('the yearly schedule adds up to the projection', () => {
  const views = computeAll(data);
  const years = annualSchedule(views);
  const interest = views[0].rows.filter((r) => r.type === 'inst').reduce((s, r) => s + r.int, 0);
  assert.ok(Math.abs(years.reduce((s, y) => s + y.interest, 0) - interest) < 0.01);
  assert.equal(years[years.length - 1].balance, 0);
});

test('shared budget falls back to the single-loan budget', () => {
  const views = computeAll(data);
  const b = budgetState(data, views);
  assert.equal(b.total, 550);
  assert.deepEqual(b.alloc, { 0: 100 });
});

test('fixed-rate end month', () => {
  assert.equal(fixedEndMonth({ rateType: 'fixed', fixedPeriodMonths: 180, startMonth: 7, startYear: 2024 }), '2039-07');
  assert.equal(fixedEndMonth({ rateType: 'variable', startMonth: 7, startYear: 2024 }), null);
});

// ---- Loan control center (ASTRO-138) ----
import { loanControl, budgetForTarget, payoffWithBudget, monthsBetween, loanChartSeries } from '../src/model.js';

test('on-track score: normal end is 0%, target is 100%, earlier is above 100%', () => {
  const [v] = computeAll(data);
  const atPayoff = { ...data, loans: [{ ...data.loans[0], settings: { ...data.loans[0].settings, targetPayoffDate: v.payoffMonth } }] };
  const [v2] = computeAll(atPayoff);
  const c = loanControl(atPayoff, v2, '2026-12');
  assert.equal(Math.round(c.score), 100);
  assert.equal(c.monthsAhead, 0);
  // A target two years after the projected payoff, still before the normal end.
  const y = +v.payoffMonth.slice(0, 4) + 2;
  const late = y + v.payoffMonth.slice(4);
  assert.ok(late < v.basePayoff);
  const later = { ...data, loans: [{ ...data.loans[0], settings: { ...data.loans[0].settings, targetPayoffDate: late } }] };
  const [v3] = computeAll(later);
  const c3 = loanControl(later, v3, '2026-12');
  assert.ok(c3.score > 100, 'finishing before the target scores above 100');
  assert.equal(c3.monthsAhead, 24);
  const expected = monthsBetween(v3.payoffMonth, v3.basePayoff) / monthsBetween(late, v3.basePayoff) * 100;
  assert.ok(Math.abs(c3.score - expected) < 1e-9);
});

test('the budget needed for the target is the smallest that gets there', () => {
  const [v] = computeAll(data);
  const target = '2040-06';
  const b = budgetForTarget(data, v, target);
  assert.ok(b > 0);
  assert.ok(payoffWithBudget(data, v, b) <= target);
  assert.ok(payoffWithBudget(data, v, b - 1) > target, 'one euro less misses the target');
});

test('control figures add up', () => {
  const [v] = computeAll(data);
  const c = loanControl(data, v, '2026-12');
  assert.ok(Math.abs(c.principal.paid + c.principal.left - c.principal.original) < 0.01);
  assert.equal(c.time.paid + c.time.left, c.time.total);
  assert.equal(c.target, '2030-12');
  assert.equal(c.rate.fixedUntil, '2039-07');
  assert.ok(Math.abs(c.rate.now - 4.52) < 1e-9);
  assert.ok(Math.abs(c.rate.after - 5.12) < 1e-9);
  assert.ok(c.monthsSaved >= 0);
});

test('without a target set, the target is the end of the fixed rate', () => {
  const noTarget = { ...data, loans: [{ ...data.loans[0], settings: { ...data.loans[0].settings, targetPayoffDate: null } }] };
  const [v] = computeAll(noTarget);
  const c = loanControl(noTarget, v, '2026-12');
  assert.equal(c.target, '2039-07');
  assert.equal(c.targetIsFixedEnd, true);
});

test('chart lines: plan, without extras, and the paid part', () => {
  const [v] = computeAll(data);
  const s = loanChartSeries(v);
  assert.equal(s.labels[s.labels.length - 1], v.basePayoff);
  assert.ok(s.paid.filter((x) => x != null).length > 0);
});

// ---- Budget entries and extras ----
import { budgetEntries, extrasSplit, nextLumpMonth } from '../src/model.js';

test('Stelios and Rena: before they are entered, the saved total counts as Stelios', () => {
  assert.deepEqual(budgetEntries({ settings: [{ key: 'budget_total', value: '1000' }] }), { stelios: 1000, rena: 0 });
  assert.deepEqual(budgetEntries({ settings: [{ key: 'budget_stelios', value: '600' }, { key: 'budget_rena', value: '400' }] }), { stelios: 600, rena: 400 });
});

test('extras split by the budget split, to the cent; paid loans get nothing', () => {
  const views = [
    { id: 1, label: 'Loan', color: '#a', sched: [{ month: '2027-04', lump: 900, confirmed: false }] },
    { id: 0, label: 'Repairs', color: '#b', sched: [{ month: '2027-04', lump: 200, confirmed: false }] },
  ];
  const split = extrasSplit(views, { 1: 82, 0: 18 }, '2027-04', 1500, [{ loanId: 1, month: '2027-04', amount: 100 }]);
  assert.equal(split[0].share, 1230);
  assert.equal(split[1].share, 270);
  assert.equal(split[0].fromBudget, 800, 'an existing one-off is not counted as budget');
  assert.equal(split[0].share + split[1].share, 1500);
  const odd = extrasSplit(views, { 1: 82, 0: 18 }, '2027-04', 1000.01, []);
  assert.equal(+(odd[0].share + odd[1].share).toFixed(2), 1000.01);
  const paidViews = [{ ...views[0], sched: [{ month: '2027-04', lump: 900, lumpPaid: true }] }, views[1]];
  const p = extrasSplit(paidViews, { 1: 82, 0: 18 }, '2027-04', 1500, []);
  assert.equal(p[0].share, 0);
  assert.equal(p[1].share, 1500, 'the open loan takes all of it');
});

test('the extras month is the next month with a planned extra payment', () => {
  const views = [{ sched: [{ month: '2026-12', lump: 0 }, { month: '2027-04', lump: 500 }] }, { sched: [{ month: '2027-08', lump: 100 }] }];
  assert.equal(nextLumpMonth(views, '2026-12'), '2027-04');
});

// ---- Ledger ----
import { ledger } from '../src/model.js';

test('ledger: every line takes its principal off the balance, to the cent', () => {
  for (const bal of [null, 5000]) {
    const d = bal ? { ...data, loans: [{ ...data.loans[0], settings: { ...data.loans[0].settings, balloonEnabled: true, balloonThreshold: bal } }] } : data;
    const [v] = computeAll(d);
    const { entries } = ledger(v, d);
    let prev = v.loan.balance;
    entries.forEach((e) => {
      assert.ok(Math.abs(prev - e.principal - e.balance) < 0.011, e.month + ' ' + e.kind + ': ' + prev + ' - ' + e.principal + ' != ' + e.balance);
      prev = e.balance;
    });
    assert.equal(entries[entries.length - 1].balance, 0);
    if (bal) assert.ok(entries.some((e) => e.kind === 'payoff'), 'the pay-off is its own line');
  }
});

test('ledger: an extra paid before the instalment shows today\'s balance after the extra', () => {
  const recs = {
    loans: [{ id: 0, position: 0, settings: { label: 'L', balance: 10000, months: 60, annualRate: 4, levy: 0, rateType: 'variable', startMonth: 1, startYear: 2026, lumpMonths: [3], lumpEnabled: false } }],
    payments: [
      { loanId: 0, month: '2026-02', kind: 'instalment', amount: 184.17, interest: 33.33, paidOn: '2026-02-28' },
      { loanId: 0, month: '2026-03', kind: 'lump', amount: 1000, interest: null, paidOn: '2026-03-16' },
    ],
    plannedLumps: [], settings: [],
  };
  const [v] = computeAll(recs);
  const l = ledger(v, recs);
  const extra = l.entries[l.todayAfter];
  assert.equal(extra.kind, 'lump');
  assert.equal(extra.paidOn, '2026-03-16');
  assert.equal(l.balanceNow, extra.balance);
  assert.equal(l.entries[l.todayAfter + 1].kind, 'instalment');
  assert.equal(l.entries[l.todayAfter + 1].paid, false);
});

// ---- Yearly totals with pay-off, and ΣΕΠΠΕ ----
import { apr } from '../src/model.js';

test('yearly totals include the pay-off: everything paid = balance + interest', () => {
  const d = { ...data, loans: [{ ...data.loans[0], settings: { ...data.loans[0].settings, balloonEnabled: true, balloonThreshold: 5000 } }] };
  const views = computeAll(d);
  const years = annualSchedule(views);
  const paid = years.reduce((s, y) => s + y.inst + y.lumps, 0);
  const interest = years.reduce((s, y) => s + y.interest, 0);
  assert.ok(Math.abs(paid - (views[0].loan.balance + interest)) < 1, paid + ' vs ' + (views[0].loan.balance + interest));
});

test('ΣΕΠΠΕ of a plain loan is its effective yearly rate', () => {
  const recs = {
    loans: [{ id: 0, position: 0, settings: { label: 'L', balance: 100000, months: 240, annualRate: 4, levy: 0.12, rateType: 'variable', startMonth: 1, startYear: 2026, lumpMonths: [8], lumpEnabled: false } }],
    payments: [], plannedLumps: [], settings: [],
  };
  const a = apr(computeAll(recs));
  const effective = (Math.pow(1 + 0.0412 / 12, 12) - 1) * 100;
  assert.ok(Math.abs(a - effective) < 0.001, a + ' vs ' + effective);
});

test('ΣΕΠΠΕ across two loans sits between their own rates', () => {
  const two = { ...data, loans: [data.loans[0], { id: 5, position: 1, settings: { ...data.loans[0].settings, annualRate: 8, balance: 20000, months: 120 } }] };
  const views = computeAll(two);
  const a = apr(views), a0 = apr([views[0]]), a1 = apr([views[1]]);
  assert.ok(a > a0 && a < a1, [a0, a, a1].join(' < '));
});
