// Figures the screens show, derived from the database records. Pure: no React, no network.
import { computeBaselineInterest, computeBaselinePayoff, computeProgressStats, computeOverdue, computeRemainingStats, computeRateChange, projFirstMonth, projEndMonth } from './engine.js';
import { projectLoan, budgetFor, plannedLumpMap, recordsToActuals } from './records.js';

export const LOAN_COLORS = ['#a78bfa', '#22d3ee', '#fbbf24', '#f472b6', '#6ee7b7'];

export function todayKey(d = new Date()) {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}

export function loanRates(loan) {
  const rate = (loan.annualRate + (loan.levy || 0)) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0) ? (loan.postFixedRate + (loan.levy || 0)) / 100 / 12 : 0;
  return { rate, postRate };
}

// Month the fixed rate ends (last fixed month), or null.
export function fixedEndMonth(loan) {
  if (loan.rateType !== 'fixed' || !(loan.fixedPeriodMonths > 0)) return null;
  let m = loan.startMonth + loan.fixedPeriodMonths, y = loan.startYear;
  while (m > 12) { m -= 12; y++; }
  return y + '-' + String(m).padStart(2, '0');
}

// What is still due for one schedule row: the instalment unless paid, the lump unless paid.
export function dueParts(row) {
  if (!row) return { inst: 0, lump: 0 };
  return {
    inst: row.confirmed ? 0 : row.inst + (row.payoff ? row.payoffAmt || 0 : 0),
    lump: row.confirmed || row.lumpPaid ? 0 : row.lump || 0,
  };
}

export function computeLoan(data, rec, index) {
  const loan = rec.settings;
  const { rate, postRate } = loanRates(loan);
  const start = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);
  const budget = budgetFor(data.settings, rec.id);
  const { rows, sched } = projectLoan(loan, budget, plannedLumpMap(data.plannedLumps, rec.id), recordsToActuals(data.payments, rec.id));
  const instRows = rows.filter((r) => r.type === 'inst');
  const payoffMonth = instRows.length ? instRows[instRows.length - 1].month : null;
  const baseInterest = computeBaselineInterest(loan.balance, start, rate, ey, em, loan.fixedPeriodMonths || 0, postRate);
  const planInterest = instRows.reduce((s, r) => s + r.int, 0);
  const progress = computeProgressStats(sched, loan.balance);
  const next = sched.find((r) => !r.confirmed);
  return {
    id: rec.id,
    position: rec.position,
    loan,
    label: loan.label || 'Loan ' + (index + 1),
    color: LOAN_COLORS[index % LOAN_COLORS.length],
    budget,
    rows,
    sched,
    payoffMonth,
    basePayoff: computeBaselinePayoff(loan.balance, start, rate, ey, em, loan.fixedPeriodMonths || 0, postRate),
    interestSaved: baseInterest - planInterest,
    outstanding: progress.latestBal,
    progress,
    next: next ? { month: next.month, ...dueParts(next) } : null,
    fixedEnd: fixedEndMonth(loan),
  };
}

export function computeAll(data) {
  return data.loans.slice().sort((a, b) => a.position - b.position || a.id - b.id).map((rec, i) => computeLoan(data, rec, i));
}

// This month across loans: what is still due and what is already paid.
export function thisMonth(views, tk) {
  let due = 0, paid = 0;
  const parts = [];
  views.forEach((v) => {
    const row = v.sched.find((r) => r.month === tk);
    if (!row) return;
    const d = dueParts(row);
    const total = row.inst + (row.lump || 0);
    const owed = d.inst + d.lump;
    due += owed;
    paid += Math.max(0, total - owed);
    parts.push({ label: v.label, color: v.color, due: owed, paid: Math.max(0, total - owed) });
  });
  return { due, paid, parts };
}

export function overdueAll(views, tk) {
  return views.map((v) => ({ label: v.label, color: v.color, ...computeOverdue(v.sched, tk) })).filter((o) => o.count > 0);
}

// Totals per calendar year across all loans.
export function annualSchedule(views) {
  const years = {};
  views.forEach((v) => {
    const endBal = {};
    v.rows.forEach((r) => {
      const y = r.month.slice(0, 4);
      const t = years[y] || (years[y] = { year: y, inst: 0, interest: 0, principal: 0, lumps: 0, balance: 0 });
      if (r.type === 'inst') { t.inst += r.inst; t.interest += r.int; t.principal += r.inst - r.int; endBal[y] = r.bal; }
      else if (r.type === 'extra') t.lumps += r.inst;
    });
    Object.keys(endBal).forEach((y) => { years[y].balance += endBal[y]; });
  });
  return Object.values(years).sort((a, b) => a.year.localeCompare(b.year));
}

// Shared budget: total a month and each loan's share in %. Falls back to the single-loan budget.
export function budgetState(data, views) {
  const get = (k) => (data.settings.find((s) => s.key === k) || {}).value;
  let alloc = null;
  try { alloc = JSON.parse(get('budget_alloc') || 'null'); } catch { alloc = null; }
  let total = parseFloat(get('budget_total'));
  if (!alloc) {
    alloc = {};
    total = 0;
    views.forEach((v, i) => { alloc[String(v.id)] = i === 0 ? 100 : 0; total += v.budget; });
  }
  views.forEach((v) => { if (alloc[String(v.id)] == null) alloc[String(v.id)] = 0; });
  return { total: total || 0, alloc };
}

// ---- Loan control center (ASTRO-138) ----

export function monthsBetween(a, b) {
  return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
}

// Payoff month for one loan with a different monthly budget. Saves nothing.
export function payoffWithBudget(data, view, budget) {
  const { rows } = projectLoan(view.loan, budget, plannedLumpMap(data.plannedLumps, view.id), recordsToActuals(data.payments, view.id));
  const inst = rows.filter((r) => r.type === 'inst');
  return inst.length ? inst[inst.length - 1].month : null;
}

// Smallest monthly budget that still finishes by the target month, to the euro. null if the budget
// cannot move the payoff (annual extra payments off) or the target cannot be reached.
export function budgetForTarget(data, view, target) {
  if (!target || view.loan.lumpEnabled === false || !(view.loan.lumpMonths || []).length) return null;
  const ok = (b) => { const p = payoffWithBudget(data, view, b); return p && p <= target; };
  let hi = Math.max(view.budget, 100);
  let tries = 0;
  while (!ok(hi)) { hi *= 2; if (++tries > 12) return null; }
  let lo = 0;
  if (ok(lo)) return 0;
  while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (ok(mid)) hi = mid; else lo = mid; }
  return hi;
}

// Everything the loan control center shows. today: 'YYYY-MM'.
export function loanControl(data, view, today) {
  const loan = view.loan;
  const { rate, postRate } = loanRates(loan);
  const start = projFirstMonth(loan);
  const { ey, em } = projEndMonth(loan);
  const target = loan.targetPayoffDate || view.fixedEnd || null;
  const normalEnd = view.basePayoff;
  const payoff = view.payoffMonth;

  let score = null, monthsAhead = null;
  if (target && normalEnd && payoff) {
    monthsAhead = monthsBetween(payoff, target);
    const span = monthsBetween(target, normalEnd);
    if (span > 0) score = (monthsBetween(payoff, normalEnd) / span) * 100;
  }
  const neededBudget = target ? budgetForTarget(data, view, target) : null;
  const budgetChange = neededBudget == null ? null : neededBudget - view.budget;

  const baseInterest = computeBaselineInterest(loan.balance, start, rate, ey, em, loan.fixedPeriodMonths || 0, postRate);
  const remaining = computeRemainingStats(view.sched);
  const paidRows = view.sched.filter((s) => s.confirmed).length;
  const openRows = view.sched.filter((s) => !s.confirmed).length;

  const fixedRow = view.fixedEnd ? view.sched.find((s) => s.month === view.fixedEnd) : null;
  const pastFixed = view.fixedEnd && today > view.fixedEnd;
  const levy = loan.levy || 0;
  const nextRow = view.sched.find((s) => !s.confirmed) || null;

  return {
    target,
    targetIsFixedEnd: !loan.targetPayoffDate && !!view.fixedEnd,
    normalEnd,
    payoff,
    score,
    monthsAhead,
    neededBudget,
    budgetChange,
    principal: { original: loan.balance, paid: view.progress.principalReduced, left: view.outstanding },
    interest: { original: baseInterest, paid: view.progress.interestPaid, left: remaining.interestLeft },
    time: { paid: paidRows, left: openRows, ends: payoff, total: paidRows + openRows },
    rate: {
      now: pastFixed && loan.postFixedRate ? loan.postFixedRate + levy : loan.annualRate + levy,
      fixedUntil: loan.rateType === 'fixed' ? view.fixedEnd : null,
      after: loan.rateType === 'fixed' && loan.postFixedRate ? loan.postFixedRate + levy : null,
      type: loan.rateType,
    },
    balanceAtFixedEnd: fixedRow ? fixedRow.bal : (view.fixedEnd && payoff && payoff <= view.fixedEnd ? 0 : null),
    rateChange: computeRateChange(view.sched, loan),
    monthsSaved: normalEnd && payoff ? monthsBetween(payoff, normalEnd) : null,
    interestSaved: view.interestSaved,
    extrasPaid: view.progress.extrasSoFar,
    next: nextRow ? { month: nextRow.month, inst: nextRow.inst, interest: nextRow.interest, principal: nextRow.principal, lump: nextRow.lump || 0, lumpPaid: !!nextRow.lumpPaid, payoff: !!nextRow.payoff, payoffAmt: nextRow.payoffAmt || 0 } : null,
  };
}

// Balance lines for the loan chart: plan (with extras), without extras, and the paid part.
export function loanChartSeries(view) {
  const base = projectLoan({ ...view.loan, lumpEnabled: false, balloonEnabled: false }, 0, {}, {}).rows.filter((r) => r.type === 'inst');
  const plan = view.rows.filter((r) => r.type === 'inst');
  const labels = [...new Set([...base.map((r) => r.month), ...plan.map((r) => r.month)])].sort();
  const planMap = {}, baseMap = {};
  plan.forEach((r) => { planMap[r.month] = r.bal; });
  base.forEach((r) => { baseMap[r.month] = r.bal; });
  const lastPaid = view.sched.filter((s) => s.confirmed).pop();
  return {
    labels,
    plan: labels.map((m) => (planMap[m] != null ? planMap[m] : null)),
    base: labels.map((m) => (baseMap[m] != null ? baseMap[m] : null)),
    paid: labels.map((m) => (lastPaid && m <= lastPaid.month && planMap[m] != null ? planMap[m] : null)),
    lastPaid: lastPaid ? lastPaid.month : null,
  };
}
