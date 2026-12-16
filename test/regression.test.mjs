// Regression tests: run genProj against known-good snapshots
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import fs from 'node:fs';
import { genProj, projEndMonth, projFirstMonth, redistributeBudgetAlloc, computeProgressStats, computeRemainingStats, computeOverdue, computeRateChange, computeBaselinePayoff } from '../src/engine.js';

const UPDATE = process.argv.includes('--update-snapshots');
const SAMPLES_DIR = path.join(__dirname, 'fixtures');
const SNAPSHOTS_DIR = path.join(__dirname, 'snapshots');

function runCase(sampleName) {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, sampleName + '.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = sample['confirmed_0_act'] ? JSON.parse(sample['confirmed_0_act']) : {};
  const manLumps = {};

  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12
    : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);

  const { rows } = genProj(
    budget,
    loan.balance,
    startKey,
    rate,
    ey, em,
    manLumps,
    loan.lumpMonth,
    actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled,
    loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0,
    postRate
  );

  const snapshotPath = path.join(SNAPSHOTS_DIR, sampleName + '.json');
  if (UPDATE) {
    fs.writeFileSync(snapshotPath, JSON.stringify(rows, null, 2) + '\n');
    return { rows, snapshot: rows };
  }
  const snapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  return { rows, snapshot };
}

// Run genProj from a sample with an explicit lumpMonths override (used by #48 tests)
function runWithLumpMonths(sampleName, lumpMonths) {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, sampleName + '.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = sample['confirmed_0_act'] ? JSON.parse(sample['confirmed_0_act']) : {};
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12 : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);
  return genProj(
    budget, loan.balance, startKey, rate, ey, em,
    {}, lumpMonths, actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate
  );
}

test('dummy-loan-95k-lump: row count matches snapshot', () => {
  const { rows, snapshot } = runCase('dummy-loan-95k-lump');
  assert.equal(rows.length, snapshot.length);
});

test('dummy-loan-95k-lump: rows match snapshot', () => {
  const { rows, snapshot } = runCase('dummy-loan-95k-lump');
  for (let i = 0; i < snapshot.length; i++) {
    const got = rows[i];
    const exp = snapshot[i];
    assert.equal(got.month, exp.month, `row ${i} month`);
    assert.equal(got.type, exp.type, `row ${i} type`);
    assert.equal(got.inst, exp.inst, `row ${i} inst`);
    assert.equal(got.int, exp.int, `row ${i} int`);
    assert.equal(got.bal, exp.bal, `row ${i} bal`);
  }
});

test('dummy-loan-95k-lump+payoff: row count matches snapshot', () => {
  const { rows, snapshot } = runCase('dummy-loan-95k-lump+payoff');
  assert.equal(rows.length, snapshot.length);
});

test('dummy-loan-95k-lump+payoff: rows match snapshot', () => {
  const { rows, snapshot } = runCase('dummy-loan-95k-lump+payoff');
  for (let i = 0; i < snapshot.length; i++) {
    const got = rows[i];
    const exp = snapshot[i];
    assert.equal(got.month, exp.month, `row ${i} month`);
    assert.equal(got.type, exp.type, `row ${i} type`);
    assert.equal(got.inst, exp.inst, `row ${i} inst`);
    assert.equal(got.int, exp.int, `row ${i} int`);
    assert.equal(got.bal, exp.bal, `row ${i} bal`);
    if (exp.settlement != null) assert.equal(got.settlement, exp.settlement, `row ${i} settlement`);
    if (exp.lump != null) assert.equal(got.lump, exp.lump, `row ${i} lump`);
  }
});

// --- #47: confirmed actuals bal must be derived from chain, not read from stored value ---

test('#47 confirmed actuals: bal derived from chain, not stored (loan-a-95k)', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, 'loan-a-95k.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = JSON.parse(sample['confirmed_0_act']);
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12 : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);

  const { sched } = genProj(
    budget, loan.balance, startKey, rate, ey, em,
    {}, loan.lumpMonth, actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate
  );

  // For every confirmed row: bal must equal prev − principal − lump (derived, not stored).
  // prev tracks through sched using each row's actual bal so the check is per-row, not cascading.
  let prev = loan.balance;
  for (const row of sched) {
    if (!row.confirmed) { prev = row.bal; continue; }
    const expectedPrin = +(row.inst - row.interest).toFixed(2);
    const expectedBal  = +Math.max(0, prev - expectedPrin - (row.lump || 0)).toFixed(2);
    assert.strictEqual(
      row.bal,
      expectedBal,
      `${row.month}: expected bal ${expectedBal} (prev=${prev} − prin=${expectedPrin} − lump=${row.lump || 0}), got ${row.bal}`
    );
    prev = row.bal;
  }
});

// --- #48: multi-month lump sum ---

test('#48 backwards-compat: lumpMonths:[4] fires same projection as lumpMonth:4', () => {
  const { rows: rowsScalar } = runWithLumpMonths('dummy-loan-95k-lump', 4);    // scalar — current api
  const { rows: rowsArray  } = runWithLumpMonths('dummy-loan-95k-lump', [4]); // array  — new api

  assert.strictEqual(rowsArray.length, rowsScalar.length, 'row count must match');
  for (let i = 0; i < rowsScalar.length; i++) {
    assert.deepEqual(rowsArray[i], rowsScalar[i], `row ${i} (${rowsScalar[i].month}) must match`);
  }
});

test('#48 multi-month: lumpMonths:[4,10] fires lumps in April and October only', () => {
  const { rows } = runWithLumpMonths('dummy-loan-95k-lump', [4, 10]);

  const firedMonths = [...new Set(
    rows.filter(r => r.type === 'extra').map(r => parseInt(r.month.split('-')[1], 10))
  )].sort((a, b) => a - b);

  assert.deepEqual(firedMonths, [4, 10], 'Lump rows must appear in April (4) and October (10) only');
});

// --- #51: lump accumulation must reset after each lump fires ---

test('#51 lump reset: accumulation resets after each lump fires (loan-a-95k-multi-lump)', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, 'loan-a-95k-multi-lump.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = JSON.parse(sample['confirmed_0_act']);
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12 : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);

  const { rows } = genProj(
    budget, loan.balance, startKey, rate, ey, em,
    {}, loan.lumpMonths, actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate
  );

  // Last confirmed lump: March 2026 (lump=1500). August 2026 is the next lump month.
  // With reset fix: accumulates ~5 months (Mar→Jul) → lump = 176.
  // Without reset:  accumulates 12 months (Jul 2025→Jul 2026) → lump = 337 (wrong).
  const aug2026 = rows.find(r => r.month === '2026-08' && r.type === 'extra');
  assert.ok(aug2026, '2026-08 must have a lump row');
  assert.strictEqual(aug2026.inst, 176, '2026-08 lump should be 176 (reset after March lump), not 337');
});

// --- #53: lump must be visible when balloon payoff fires in the same month as auto-lump ---

test('#53 lump visible when balloon payoff fires in same month as auto-lump', () => {
  // dummy-loan-95k-lump+payoff: balloon fires in 2037-04 (April = lump month), lump=5879.
  // The lump must appear as a separate 'extra' row so the UI can display it.
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, 'dummy-loan-95k-lump+payoff.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = sample['confirmed_0_act'] ? JSON.parse(sample['confirmed_0_act']) : {};
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12
    : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);

  const { rows, sched } = genProj(
    budget, loan.balance, startKey, rate, ey, em,
    {}, loan.lumpMonth, actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate
  );

  const payoff = sched.find(s => s.payoff);
  assert.ok(payoff, 'payoff sched entry must exist');
  assert.ok(payoff.lump > 0, 'payoff month must have a lump (test setup: 2037-04)');

  const extraRow = rows.find(r => r.month === payoff.month && r.type === 'extra');
  assert.ok(extraRow, `rows must contain an 'extra' entry for ${payoff.month} showing the lump`);
  assert.strictEqual(extraRow.inst, payoff.lump, 'extra row inst must equal the lump amount');
});

// --- #90-93: redistributeBudgetAlloc ---

test('#90-93 redistributeBudgetAlloc: 2 loans — complement auto-adjusts', () => {
  const result = redistributeBudgetAlloc({'0':70,'1':30}, '0', 60);
  assert.strictEqual(result['0'], 60);
  assert.strictEqual(result['1'], 40);
  assert.strictEqual(result['0'] + result['1'], 100);
});

test('#90-93 redistributeBudgetAlloc: 3 loans — proportional redistribution sums to 100', () => {
  // remaining 50 across {1:30,2:10} → proportional: 1 gets 37 or 38, 2 gets 12 or 13
  const result = redistributeBudgetAlloc({'0':60,'1':30,'2':10}, '0', 50);
  assert.strictEqual(result['0'], 50);
  assert.strictEqual(result['1'] + result['2'], 50, 'others must sum to 50');
  assert.strictEqual(result['0'] + result['1'] + result['2'], 100);
});

test('#90-93 redistributeBudgetAlloc: all-zero others — distributes evenly', () => {
  const result = redistributeBudgetAlloc({'0':100,'1':0}, '0', 70);
  assert.strictEqual(result['0'], 70);
  assert.strictEqual(result['1'], 30);
});

// --- paid-to-date figures behind the dashboard loan cards ---

test('computeProgressStats: principalReduced includes lump sums, not just instalment principal', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, 'loan-a-95k.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const budget = parseFloat(sample['lt_budget_0']);
  const actuals = JSON.parse(sample['confirmed_0_act']);

  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0)
    ? (loan.postFixedRate + loan.levy) / 100 / 12
    : 0;
  const startKey = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);

  const { sched } = genProj(
    budget, loan.balance, startKey, rate, ey, em,
    {}, loan.lumpMonths || [loan.lumpMonth], actuals,
    loan.lumpEnabled !== false,
    loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate
  );

  const ps = computeProgressStats(sched, loan.balance);
  const confirmed = sched.filter(s => s.confirmed);
  const instPrincipal = +confirmed.reduce((a, s) => a + s.principal, 0).toFixed(2);

  assert.strictEqual(confirmed.length, 22, 'fixture must have 22 confirmed rows');
  assert.strictEqual(ps.extrasSoFar, 2912, 'confirmed lump sums');
  assert.strictEqual(instPrincipal, 3956.19, 'instalment principal alone');
  assert.strictEqual(ps.principalReduced, 6868.19, 'balance reduction');
  assert.strictEqual(ps.interestPaid, 7668.02, 'confirmed interest');

  // The card's "of which lumps" line exists because of this identity:
  assert.strictEqual(
    +(instPrincipal + ps.extrasSoFar).toFixed(2), ps.principalReduced,
    'principalReduced must equal instalment principal + lump sums'
  );
});

test('computeRemainingStats: counts only unconfirmed rows, so paid interest and lumps are excluded', () => {
  const sched = [
    { confirmed: true, interest: 100, lump: 500 },
    { confirmed: true, interest: 90, lump: 0 },
    { confirmed: false, interest: 80.25, lump: 0 },
    { confirmed: false, interest: 70.5, lump: 300 },
    { confirmed: false, interest: 60, lump: 200 },
  ];
  assert.deepStrictEqual(computeRemainingStats(sched), {
    interestLeft: 210.75,
    lumpCount: 2,
    lumpTotal: 500,
  });
});

test('computeRemainingStats: nothing left when every row is confirmed', () => {
  const sched = [{ confirmed: true, interest: 100, lump: 500 }];
  assert.deepStrictEqual(computeRemainingStats(sched), { interestLeft: 0, lumpCount: 0, lumpTotal: 0 });
});

// Overdue check. Dates are fixed so the results never depend on the day the tests run.
function schedFor(sampleName) {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, sampleName + '.json'), 'utf8'));
  const loan = JSON.parse(sample.lt_loans)[0];
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0) ? (loan.postFixedRate + loan.levy) / 100 / 12 : 0;
  const { ey, em } = projEndMonth(loan);
  return genProj(parseFloat(sample['lt_budget_0']), loan.balance, projFirstMonth(loan), rate, ey, em, {}, loan.lumpMonth,
    JSON.parse(sample['confirmed_0_act'] || '{}'), loan.lumpEnabled !== false, loan.lumpEffect || 'reduce-installment',
    !!loan.balloonEnabled, loan.balloonThreshold || 0, loan.fixedPeriodMonths || 0, postRate).sched;
}

test('computeOverdue: unconfirmed months that have ended are overdue (loan-a-95k, today 2026-11)', () => {
  // Last confirmed month in this fixture is 2026-05.
  assert.deepStrictEqual(computeOverdue(schedFor('loan-a-95k'), '2026-11'), {
    count: 5,
    months: ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10'],
  });
});

test('computeOverdue: the current month is never overdue', () => {
  const sched = schedFor('loan-a-95k');
  assert.deepStrictEqual(computeOverdue(sched, '2026-06'), { count: 0, months: [] });
  assert.deepStrictEqual(computeOverdue(sched, '2026-07'), { count: 1, months: ['2026-06'] });
});

test('computeOverdue: nothing overdue before the loan starts or when every past row is confirmed', () => {
  const sched = [
    { month: '2026-01', confirmed: true },
    { month: '2026-02', confirmed: true },
    { month: '2026-03', confirmed: false },
  ];
  assert.deepStrictEqual(computeOverdue(sched, '2025-12'), { count: 0, months: [] });
  assert.deepStrictEqual(computeOverdue(sched, '2026-03'), { count: 0, months: [] });
});

test('computeOverdue: a gap between confirmed months counts, and a year boundary compares correctly', () => {
  const sched = [
    { month: '2025-11', confirmed: true },
    { month: '2025-12', confirmed: false },
    { month: '2026-01', confirmed: true },
    { month: '2026-02', confirmed: false },
  ];
  assert.deepStrictEqual(computeOverdue(sched, '2026-02'), { count: 1, months: ['2025-12'] });
});

// Rate change at the end of a fixed period.
function loanOf(sampleName, patch) {
  const sample = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, sampleName + '.json'), 'utf8'));
  return Object.assign(JSON.parse(sample.lt_loans)[0], patch || {});
}

test('computeRateChange: loan-a-95k instalment goes from 512.00 in Jul 2039 to 526.40', () => {
  const rc = computeRateChange(schedFor('loan-a-95k'), loanOf('loan-a-95k'));
  assert.deepStrictEqual(rc, { month: '2039-07', before: 512, after: 526.4 });
});

test('computeRateChange: the new instalment is the annuity on the balance left, at the later rate', () => {
  const loan = loanOf('loan-a-95k');
  const sched = schedFor('loan-a-95k');
  const k = loan.fixedPeriodMonths;
  const post = (loan.postFixedRate + loan.levy) / 100 / 12;
  const left = sched.length - k;
  const expected = sched[k - 1].bal * post / (1 - Math.pow(1 + post, -left));
  assert.equal(computeRateChange(sched, loan).after, +expected.toFixed(2));
});

test('computeRateChange: nothing for variable loans, fixed loans without a later rate, or a fixed period past the schedule', () => {
  const sched = schedFor('loan-a-95k');
  assert.equal(computeRateChange(sched, loanOf('loan-a-95k', { rateType: 'variable' })), null);
  assert.equal(computeRateChange(sched, loanOf('loan-a-95k', { postFixedRate: 0 })), null);
  assert.equal(computeRateChange(sched, loanOf('loan-a-95k', { fixedPeriodMonths: 0 })), null);
  assert.equal(computeRateChange(sched, loanOf('loan-a-95k', { fixedPeriodMonths: sched.length })), null);
});

test('computeBaselinePayoff: the no-extras plan for loan-a-95k ends in the last month of its 25-year term', () => {
  const loan = loanOf('loan-a-95k');
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const post = (loan.postFixedRate + loan.levy) / 100 / 12;
  const { ey, em } = projEndMonth(loan);
  // Starts Jul 2024; first instalment Aug 2024; 300 instalments end Jul 2049.
  assert.equal(computeBaselinePayoff(loan.balance, projFirstMonth(loan), rate, ey, em, loan.fixedPeriodMonths, post), '2049-07');
});
