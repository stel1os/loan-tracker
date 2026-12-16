// Payment records for the v2 database (ASTRO-136). Pure functions: no DOM, no storage, no network.
//
// The old app saved one bundle of text keys (lt_loans, lt_budget_*, lt_manlump_*, confirmed_*_act).
// The database keeps:
//   loans          {id, position, settings}         settings = the old loan object, unchanged
//   settings       {key, value}                     budget_total, budget_alloc, budget_<loanId>
//   payments       {loanId, month, kind, amount, interest, paidOn}
//                  kind 'instalment' (interest set) or 'lump'; one row per loan, month and kind
//   plannedLumps   {loanId, month, amount}          one-time extra payments planned for later
//
// The engine still works month by month, so recordsToActuals turns payments back into its actuals map.
// A month with only its lump paid becomes {lumpOnly:true, lump}: the engine then projects that month's
// instalment as still due.

const engineLib = (typeof module !== 'undefined' && module.exports) ? require('./engine.js') : globalThis;

function parseJSON(text, fallback) {
  try { const v = JSON.parse(text); return v == null ? fallback : v; } catch (e) { return fallback; }
}

// Old bundle -> records. Loses nothing the engine uses; unsaved draft rows are dropped (the engine ignores them).
function bundleToRecords(bundle) {
  const loans = parseJSON(bundle.lt_loans, []);
  if (!Array.isArray(loans)) throw new Error('lt_loans is not a list');
  const out = { loans: [], settings: [], payments: [], plannedLumps: [] };
  loans.forEach((loan, i) => {
    const settings = Object.assign({}, loan);
    if (!Array.isArray(settings.lumpMonths)) settings.lumpMonths = [settings.lumpMonth != null ? settings.lumpMonth : 8];
    delete settings.lumpMonth;
    delete settings.id;
    out.loans.push({ id: i, position: i, settings });
    const acts = parseJSON(bundle['confirmed_' + i + '_act'], {});
    Object.keys(acts).sort().forEach((key) => {
      const a = acts[key];
      const m = /^(\d{4}-\d{2})_inst$/.exec(key);
      if (!m || !a || !a.saved) return;
      out.payments.push({ loanId: i, month: m[1], kind: 'instalment', amount: +(+a.inst).toFixed(2), interest: +(+a.int).toFixed(2), paidOn: null });
      if (+a.lump > 0) out.payments.push({ loanId: i, month: m[1], kind: 'lump', amount: +(+a.lump).toFixed(2), interest: null, paidOn: null });
    });
    const man = parseJSON(bundle['lt_manlump_' + i], {});
    Object.keys(man).sort().forEach((month) => {
      if (+man[month] > 0) out.plannedLumps.push({ loanId: i, month, amount: +man[month] });
    });
    if (bundle['lt_budget_' + i] != null) out.settings.push({ key: 'budget_' + i, value: String(bundle['lt_budget_' + i]) });
  });
  if (bundle.lt_budget_total != null) out.settings.push({ key: 'budget_total', value: String(bundle.lt_budget_total) });
  if (bundle.lt_budget_alloc != null) out.settings.push({ key: 'budget_alloc', value: String(bundle.lt_budget_alloc) });
  return out;
}

// Payments of one loan -> the engine's actuals map.
function recordsToActuals(payments, loanId) {
  const byMonth = {};
  payments.filter((p) => p.loanId === loanId).forEach((p) => {
    const b = byMonth[p.month] || (byMonth[p.month] = {});
    b[p.kind] = p;
  });
  const acts = {};
  Object.keys(byMonth).forEach((month) => {
    const b = byMonth[month];
    const lump = b.lump ? +b.lump.amount : 0;
    if (b.instalment) acts[month + '_inst'] = { inst: +b.instalment.amount, int: +b.instalment.interest, lump, saved: true };
    else if (lump > 0) acts[month + '_inst'] = { lumpOnly: true, lump };
  });
  return acts;
}

function settingValue(settings, key) {
  const s = settings.find((x) => x.key === key);
  return s ? s.value : null;
}

// Same rule as the old app's effectiveBudget: shared pool x allocation, else the loan's own budget, else 1000.
function budgetFor(settings, loanId) {
  const alloc = parseJSON(settingValue(settings, 'budget_alloc'), null);
  if (!alloc) return parseFloat(settingValue(settings, 'budget_' + loanId)) || 1000;
  return (parseFloat(settingValue(settings, 'budget_total')) || 0) * (alloc[String(loanId)] || 0) / 100;
}

// Runs the engine for one loan exactly as the old app's computeAllLoansData does.
function projectLoan(loan, budget, plannedLumps, actuals) {
  const { genProj, projFirstMonth, projEndMonth } = engineLib;
  const rate = (loan.annualRate + loan.levy) / 100 / 12;
  const postRate = (loan.postFixedRate && loan.fixedPeriodMonths > 0) ? ((loan.postFixedRate + loan.levy) / 100 / 12) : 0;
  const { ey, em } = projEndMonth(loan);
  return genProj(budget, loan.balance, projFirstMonth(loan), rate, ey, em, plannedLumps, loan.lumpMonths, actuals,
    loan.lumpEnabled !== false, loan.lumpEffect || 'reduce-installment', !!loan.balloonEnabled, loan.balloonThreshold || 0,
    loan.fixedPeriodMonths || 0, postRate);
}

function plannedLumpMap(plannedLumps, loanId) {
  const map = {};
  plannedLumps.filter((p) => p.loanId === loanId).forEach((p) => { map[p.month] = +p.amount; });
  return map;
}

// Projects every loan from records.
function projectRecords(rec) {
  return rec.loans.slice().sort((a, b) => a.position - b.position).map((l) => ({
    id: l.id,
    sched: projectLoan(l.settings, budgetFor(rec.settings, l.id), plannedLumpMap(rec.plannedLumps, l.id), recordsToActuals(rec.payments, l.id)).sched,
  }));
}

// Projects every loan straight from the old bundle, the way the old app does.
function projectBundle(bundle) {
  const loans = parseJSON(bundle.lt_loans, []);
  const settings = [];
  ['lt_budget_total', 'lt_budget_alloc'].forEach((k) => { if (bundle[k] != null) settings.push({ key: k.slice(3), value: String(bundle[k]) }); });
  loans.forEach((_, i) => { if (bundle['lt_budget_' + i] != null) settings.push({ key: 'budget_' + i, value: String(bundle['lt_budget_' + i]) }); });
  return loans.map((loan, i) => {
    const l = Object.assign({}, loan);
    if (!Array.isArray(l.lumpMonths)) l.lumpMonths = [l.lumpMonth != null ? l.lumpMonth : 8];
    return { id: i, sched: projectLoan(l, budgetFor(settings, i), parseJSON(bundle['lt_manlump_' + i], {}), parseJSON(bundle['confirmed_' + i + '_act'], {})).sched };
  });
}

// Compares two projections row by row, to the cent. Returns a list of differences (empty when they match).
function compareProjections(a, b) {
  const diffs = [];
  if (a.length !== b.length) diffs.push('loan count ' + a.length + ' vs ' + b.length);
  const fields = ['principal', 'interest', 'inst', 'lump', 'bal'];
  a.forEach((la, i) => {
    const lb = b[i];
    if (!lb) return;
    if (la.sched.length !== lb.sched.length) diffs.push('loan ' + i + ': ' + la.sched.length + ' vs ' + lb.sched.length + ' months');
    la.sched.forEach((ra, j) => {
      const rb = lb.sched[j];
      if (!rb) return;
      if (ra.month !== rb.month || !!ra.confirmed !== !!rb.confirmed) { diffs.push('loan ' + i + ' ' + ra.month + ': month or paid status differs'); return; }
      fields.forEach((f) => {
        if (Math.round((+ra[f] || 0) * 100) !== Math.round((+rb[f] || 0) * 100)) diffs.push('loan ' + i + ' ' + ra.month + ' ' + f + ': ' + ra[f] + ' vs ' + rb[f]);
      });
    });
  });
  return diffs;
}

if (typeof module !== 'undefined') module.exports = { bundleToRecords, recordsToActuals, budgetFor, projectLoan, projectRecords, projectBundle, compareProjections, plannedLumpMap };
