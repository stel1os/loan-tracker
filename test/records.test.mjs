// Tests for the move from the old saved bundle to payment records (src/records.js, ASTRO-136).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
import { bundleToRecords, recordsToActuals, projectRecords, projectBundle, compareProjections, projectLoan } from '../src/records.js';
import { computeProgressStats } from '../src/engine.js';

const FIX = path.join(__dirname, 'fixtures');
const fixtures = fs.readdirSync(FIX).filter((f) => f.endsWith('.json'));

for (const f of fixtures) {
  test('moving ' + f + ' to records changes no figure, to the cent', () => {
    const bundle = JSON.parse(fs.readFileSync(path.join(FIX, f), 'utf8'));
    const diffs = compareProjections(projectBundle(bundle), projectRecords(bundleToRecords(bundle)));
    assert.deepEqual(diffs, []);
  });
}

test('two loans, a shared budget and planned lumps move over unchanged', () => {
  const one = JSON.parse(fs.readFileSync(path.join(FIX, 'loan-a-95k-multi-lump.json'), 'utf8'));
  const loan = JSON.parse(one.lt_loans)[0];
  const bundle = {
    lt_loans: JSON.stringify([loan, { ...loan, id: 1, label: 'Second', balance: 20000, months: 120 }]),
    lt_budget_total: '1200',
    lt_budget_alloc: JSON.stringify({ 0: 70, 1: 30 }),
    confirmed_0_act: one.confirmed_0_act,
    lt_manlump_1: JSON.stringify({ '2027-03': 2500 }),
  };
  const rec = bundleToRecords(bundle);
  assert.equal(rec.loans.length, 2);
  assert.deepEqual(rec.plannedLumps, [{ loanId: 1, month: '2027-03', amount: 2500 }]);
  assert.deepEqual(compareProjections(projectBundle(bundle), projectRecords(rec)), []);
});

test('each paid instalment and lump becomes its own record', () => {
  const bundle = {
    lt_loans: JSON.stringify([{ id: 0, label: 'L', balance: 10000, months: 60, annualRate: 4, levy: 0, rateType: 'variable', startMonth: 1, startYear: 2026, lumpMonths: [8] }]),
    confirmed_0_act: JSON.stringify({ '2026-02_inst': { inst: 184.17, int: 33.33, lump: 500, saved: true }, '2026-03_inst': { inst: 184.17, int: 31.5, lump: 0, saved: false } }),
  };
  const rec = bundleToRecords(bundle);
  assert.deepEqual(rec.payments, [
    { loanId: 0, month: '2026-02', kind: 'instalment', amount: 184.17, interest: 33.33, paidOn: null },
    { loanId: 0, month: '2026-02', kind: 'lump', amount: 500, interest: null, paidOn: null },
  ]);
  assert.equal(rec.loans[0].settings.id, undefined, 'the loan id lives on the record, not in its settings');
});

test('a lump paid before the instalment: the lump counts as paid, the instalment stays due', () => {
  const loan = { balance: 10000, months: 60, annualRate: 4, levy: 0, rateType: 'variable', startMonth: 1, startYear: 2026, lumpMonths: [8], lumpEnabled: false };
  const paid = [
    { loanId: 0, month: '2026-02', kind: 'instalment', amount: 184.17, interest: 33.33, paidOn: '2026-02-28' },
    { loanId: 0, month: '2026-03', kind: 'lump', amount: 1000, interest: null, paidOn: '2026-03-16' },
  ];
  const acts = recordsToActuals(paid, 0);
  assert.deepEqual(acts['2026-03_inst'], { lumpOnly: true, lump: 1000 });
  const { sched } = projectLoan(loan, 1000, {}, acts);
  const feb = sched.find((s) => s.month === '2026-02');
  const mar = sched.find((s) => s.month === '2026-03');
  assert.equal(feb.confirmed, true);
  assert.equal(mar.confirmed, false, 'March instalment is still due');
  assert.equal(mar.lumpPaid, true);
  assert.equal(mar.lump, 1000);
  assert.equal(mar.balAfterLump, +(feb.bal - 1000).toFixed(2));
  // March interest is charged on the balance after the lump.
  assert.equal(mar.interest, +((feb.bal - 1000) * 0.04 / 12).toFixed(2));
  const stats = computeProgressStats(sched, 10000);
  assert.equal(stats.latestBal, mar.balAfterLump);
  assert.equal(stats.extrasSoFar, 1000);
  assert.equal(stats.interestPaid, 33.33, 'March interest is not counted as paid yet');
});
