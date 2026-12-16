// Loan Tracker v2 data service (ASTRO-136). Cloudflare Pages Function on /api/v2/*, backed by D1.
//
// GET    /api/v2/data                         everything: {loans, payments, plannedLumps, settings}
// POST   /api/v2/loans          {settings}    add a loan -> {id}
// PUT    /api/v2/loans/:id      {settings, position?}
// DELETE /api/v2/loans/:id                    removes the loan with its payments and planned lumps
// PUT    /api/v2/payments       {loanId, month, kind, amount, interest?, paidOn?}   record or change a payment
// DELETE /api/v2/payments       {loanId, month, kind}
// PUT    /api/v2/planned-lumps  {loanId, month, amount}   amount 0 removes it
// PUT    /api/v2/settings       {key, value}   budget_total, budget_alloc, budget_<id>, budget_stelios, budget_rena, extras_YYYY-MM
// POST   /api/v2/import         {loans, payments, plannedLumps, settings}   replaces everything (file import)
// POST   /api/v2/migrate        {write?: true}   copies the old KV bundle into D1; without write it only reports
//
// Sign-in: same checks as /api/state (Access token, one allowed email). Settings: ALLOWED_EMAIL,
// ACCESS_TEAM_DOMAIN, ACCESS_AUD. Bindings: DB (D1); LOAN_STATE (KV, read only here, for the move).

import { verifyAccessToken } from '../state.js';
import * as records from '../../../src/records.js';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// budget_stelios and budget_rena add up to budget_total; extras_YYYY-MM is cash on hand entered in a lump month.
const SETTING_RE = /^(budget_total|budget_alloc|budget_\d+|budget_stelios|budget_rena|extras_\d{4}-(0[1-9]|1[0-2]))$/;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}
class Bad extends Error {}
const need = (ok, msg) => { if (!ok) throw new Bad(msg); };
const num = (v) => typeof v === 'number' && isFinite(v);

function checkSettings(s) {
  need(s && typeof s === 'object' && !Array.isArray(s), 'settings must be an object');
  need(num(s.balance) && s.balance > 0, 'settings.balance must be a positive number');
  need(Number.isInteger(s.months) && s.months > 0, 'settings.months must be a whole number of months');
  need(num(s.annualRate), 'settings.annualRate must be a number');
  need(Number.isInteger(s.startMonth) && s.startMonth >= 1 && s.startMonth <= 12, 'settings.startMonth must be 1-12');
  need(Number.isInteger(s.startYear), 'settings.startYear must be a year');
  const clean = Object.assign({}, s);
  delete clean.id;
  return JSON.stringify(clean);
}
function checkPayment(p, full) {
  need(p && Number.isInteger(p.loanId), 'loanId must be a whole number');
  need(MONTH_RE.test(p.month || ''), 'month must be YYYY-MM');
  need(p.kind === 'instalment' || p.kind === 'lump', "kind must be 'instalment' or 'lump'");
  if (!full) return;
  need(num(p.amount) && p.amount >= 0, 'amount must be a number, 0 or more');
  if (p.kind === 'instalment') need(num(p.interest) && p.interest >= 0, 'an instalment needs its interest');
  need(p.paidOn == null || DATE_RE.test(p.paidOn), 'paidOn must be YYYY-MM-DD');
}

async function readAll(db) {
  const [loans, payments, lumps, settings] = await db.batch([
    db.prepare('SELECT id, position, settings FROM loans ORDER BY position, id'),
    db.prepare('SELECT loan_id, month, kind, amount, interest, paid_on FROM payments ORDER BY loan_id, month, kind'),
    db.prepare('SELECT loan_id, month, amount FROM planned_lumps ORDER BY loan_id, month'),
    db.prepare('SELECT key, value FROM settings ORDER BY key'),
  ]);
  return {
    loans: loans.results.map((r) => ({ id: r.id, position: r.position, settings: JSON.parse(r.settings) })),
    payments: payments.results.map((r) => ({ loanId: r.loan_id, month: r.month, kind: r.kind, amount: r.amount, interest: r.interest, paidOn: r.paid_on })),
    plannedLumps: lumps.results.map((r) => ({ loanId: r.loan_id, month: r.month, amount: r.amount })),
    settings: settings.results.filter((r) => SETTING_RE.test(r.key)).map((r) => ({ key: r.key, value: r.value })),
  };
}

// Statements that replace everything with the given records. Checks each item first.
function replaceAllStatements(db, rec) {
  need(rec && Array.isArray(rec.loans) && Array.isArray(rec.payments) && Array.isArray(rec.plannedLumps) && Array.isArray(rec.settings), 'loans, payments, plannedLumps and settings must be lists');
  const ids = new Set();
  const st = [
    db.prepare('DELETE FROM payments'), db.prepare('DELETE FROM planned_lumps'),
    db.prepare("DELETE FROM settings WHERE key LIKE 'budget%' OR key LIKE 'extras%'"), db.prepare('DELETE FROM loans'),
  ];
  rec.loans.forEach((l, i) => {
    need(Number.isInteger(l.id) && !ids.has(l.id), 'each loan needs its own whole-number id');
    ids.add(l.id);
    st.push(db.prepare('INSERT INTO loans (id, position, settings) VALUES (?, ?, ?)').bind(l.id, Number.isInteger(l.position) ? l.position : i, checkSettings(l.settings)));
  });
  rec.payments.forEach((p) => {
    checkPayment(p, true);
    need(ids.has(p.loanId), 'a payment belongs to a loan that is not in the file');
    st.push(db.prepare('INSERT INTO payments (loan_id, month, kind, amount, interest, paid_on) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(p.loanId, p.month, p.kind, p.amount, p.kind === 'instalment' ? p.interest : null, p.paidOn || null));
  });
  rec.plannedLumps.forEach((p) => {
    need(ids.has(p.loanId) && MONTH_RE.test(p.month || '') && num(p.amount) && p.amount > 0, 'planned lumps need a loan, a month and an amount');
    st.push(db.prepare('INSERT INTO planned_lumps (loan_id, month, amount) VALUES (?, ?, ?)').bind(p.loanId, p.month, p.amount));
  });
  rec.settings.forEach((s) => {
    need(SETTING_RE.test(s.key || '') && typeof s.value === 'string', 'unknown setting ' + s.key);
    st.push(db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)').bind(s.key, s.value));
  });
  return st;
}

async function migrate(db, env, email, body) {
  if (!env.LOAN_STATE) return json({ error: 'old storage not connected' }, 500);
  // Always the live app's copy: preview deployments may set KEY_PREFIX for their own scratch copy.
  const stored = await env.LOAN_STATE.get('state:' + email, 'json');
  if (!stored || !stored.data || !stored.data.lt_loans) return json({ error: 'nothing saved in the old app' }, 404);
  const rec = records.bundleToRecords(stored.data);
  const diffs = records.compareProjections(records.projectBundle(stored.data), records.projectRecords(rec));
  const report = { oldSavedAt: stored.savedAt, loans: rec.loans.length, payments: rec.payments.length, plannedLumps: rec.plannedLumps.length, diffs, written: false };
  if (!body || body.write !== true) return json(report);
  if (diffs.length) return json({ ...report, error: 'figures differ; nothing written' }, 409);
  const st = replaceAllStatements(db, rec);
  st.push(db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('moved_from_kv', ?)").bind(JSON.stringify({ oldSavedAt: stored.savedAt, at: new Date().toISOString() })));
  await db.batch(st);
  return json({ ...report, written: true });
}

export async function handle(request, env, deps = {}) {
  const verify = deps.verify || ((t) => verifyAccessToken(t, env, deps));
  const allowed = String(env.ALLOWED_EMAIL || '').trim().toLowerCase();
  const email = await verify(request.headers.get('Cf-Access-Jwt-Assertion'));
  if (!allowed || !email || email !== allowed) return json({ error: 'forbidden' }, 403);
  const db = env.DB;
  if (!db) return json({ error: 'database not connected' }, 500);

  const url = new URL(request.url);
  const parts = url.pathname.replace(/^\/api\/v2\/?/, '').split('/').filter(Boolean);
  const route = request.method + ' ' + (parts[0] || '');
  let body = null;
  if (request.method === 'POST' || request.method === 'PUT' || request.method === 'DELETE') {
    const text = await request.text();
    if (text.length > 2 * 1024 * 1024) return json({ error: 'too large' }, 413);
    if (text) { try { body = JSON.parse(text); } catch { return json({ error: 'not JSON' }, 400); } }
  }

  try {
    switch (route) {
      case 'GET data':
        return json(await readAll(db));
      case 'POST loans': {
        need(body, 'body required');
        const settings = checkSettings(body.settings);
        const r = await db.prepare('SELECT COALESCE(MAX(id), -1) + 1 AS id, COALESCE(MAX(position), -1) + 1 AS pos FROM loans').first();
        await db.prepare('INSERT INTO loans (id, position, settings) VALUES (?, ?, ?)').bind(r.id, r.pos, settings).run();
        return json({ id: r.id });
      }
      case 'PUT loans': {
        const id = Number(parts[1]);
        need(Number.isInteger(id) && body, 'loan id and body required');
        const settings = checkSettings(body.settings);
        const res = Number.isInteger(body.position)
          ? await db.prepare("UPDATE loans SET settings = ?, position = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(settings, body.position, id).run()
          : await db.prepare("UPDATE loans SET settings = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").bind(settings, id).run();
        if (!res.meta.changes) return json({ error: 'no such loan' }, 404);
        return json({ id });
      }
      case 'DELETE loans': {
        const id = Number(parts[1]);
        need(Number.isInteger(id), 'loan id required');
        await db.batch([
          db.prepare('DELETE FROM payments WHERE loan_id = ?').bind(id),
          db.prepare('DELETE FROM planned_lumps WHERE loan_id = ?').bind(id),
          db.prepare('DELETE FROM settings WHERE key = ?').bind('budget_' + id),
          db.prepare('DELETE FROM loans WHERE id = ?').bind(id),
        ]);
        return json({ id });
      }
      case 'PUT payments': {
        checkPayment(body, true);
        const loan = await db.prepare('SELECT id FROM loans WHERE id = ?').bind(body.loanId).first();
        if (!loan) return json({ error: 'no such loan' }, 404);
        await db.prepare('INSERT INTO payments (loan_id, month, kind, amount, interest, paid_on) VALUES (?, ?, ?, ?, ?, ?) ' +
          'ON CONFLICT (loan_id, month, kind) DO UPDATE SET amount = excluded.amount, interest = excluded.interest, paid_on = excluded.paid_on')
          .bind(body.loanId, body.month, body.kind, body.amount, body.kind === 'instalment' ? body.interest : null, body.paidOn || null).run();
        return json({ ok: true });
      }
      case 'DELETE payments':
        checkPayment(body, false);
        await db.prepare('DELETE FROM payments WHERE loan_id = ? AND month = ? AND kind = ?').bind(body.loanId, body.month, body.kind).run();
        return json({ ok: true });
      case 'PUT planned-lumps': {
        need(body && Number.isInteger(body.loanId) && MONTH_RE.test(body.month || '') && num(body.amount) && body.amount >= 0, 'loanId, month and amount required');
        if (body.amount === 0) await db.prepare('DELETE FROM planned_lumps WHERE loan_id = ? AND month = ?').bind(body.loanId, body.month).run();
        else await db.prepare('INSERT INTO planned_lumps (loan_id, month, amount) VALUES (?, ?, ?) ON CONFLICT (loan_id, month) DO UPDATE SET amount = excluded.amount').bind(body.loanId, body.month, body.amount).run();
        return json({ ok: true });
      }
      case 'PUT settings':
        need(body && SETTING_RE.test(body.key || '') && typeof body.value === 'string', 'key and text value required');
        await db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').bind(body.key, body.value).run();
        return json({ ok: true });
      case 'POST import':
        await db.batch(replaceAllStatements(db, body));
        return json(await readAll(db));
      case 'POST migrate':
        return await migrate(db, env, email, body);
      default:
        return json({ error: 'not found' }, 404);
    }
  } catch (e) {
    if (e instanceof Bad) return json({ error: e.message }, 400);
    throw e;
  }
}

export const onRequest = (context) => handle(context.request, context.env);
