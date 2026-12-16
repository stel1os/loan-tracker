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
