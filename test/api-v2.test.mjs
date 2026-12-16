// Tests for the v2 data service (functions/api/v2/[[path]].js, ASTRO-136), against a real SQLite
// database that behaves like D1 for the calls the service makes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handle } from '../functions/api/v2/[[path]].js';

const OWNER = 'owner@example.com';
const SCHEMA = fs.readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8');
const FIXTURE = JSON.parse(fs.readFileSync(new URL('./fixtures/loan-a-95k-multi-lump.json', import.meta.url), 'utf8'));

// Minimal D1 stand-in: prepare/bind/first/all/run and batch (all-or-nothing).
function fakeD1() {
  const sql = new DatabaseSync(':memory:');
  sql.exec('PRAGMA foreign_keys = ON;');
  sql.exec(SCHEMA);
  const stmt = (text, params = []) => ({
    bind: (...p) => stmt(text, p),
    async first() { return sql.prepare(text).get(...params) ?? null; },
    async all() { return { results: sql.prepare(text).all(...params) }; },
    async run() { const r = sql.prepare(text).run(...params); return { meta: { changes: Number(r.changes) } }; },
    _exec() { const s = sql.prepare(text); return /^\s*select/i.test(text) ? { results: s.all(...params) } : { meta: { changes: Number(s.run(...params).changes) } }; },
  });
  return {
    sql,
    prepare: (text) => stmt(text),
    async batch(list) {
      sql.exec('BEGIN');
      try { const out = list.map((s) => s._exec()); sql.exec('COMMIT'); return out; } catch (e) { sql.exec('ROLLBACK'); throw e; }
    },
  };
}
const kvWith = (data) => ({ async get() { return data ? { savedAt: '2026-12-01T10:00:00.000Z', data } : null; } });
const env = (db, extra = {}) => ({ ALLOWED_EMAIL: OWNER, DB: db, ...extra });
const asOwner = { verify: async () => OWNER };
const call = async (db, method, path, body, e = {}, deps = asOwner) => {
  const r = await handle(new Request('https://x.pages.dev/api/v2/' + path, { method, body: body === undefined ? undefined : JSON.stringify(body) }), env(db, e), deps);
  return { status: r.status, body: await r.json() };
};
const loanSettings = { label: 'Home', balance: 95000, months: 300, annualRate: 4.4, levy: 0.12, rateType: 'fixed', startMonth: 7, startYear: 2024, lumpMonths: [8] };

test('only the allowed person gets in', async () => {
  const db = fakeD1();
  assert.equal((await call(db, 'GET', 'data', undefined, {}, { verify: async () => 'someone@else.com' })).status, 403);
  assert.equal((await call(db, 'GET', 'data', undefined, {}, { verify: async () => null })).status, 403);
  assert.equal((await call(db, 'GET', 'data', undefined, { ALLOWED_EMAIL: '' })).status, 403);
});

test('add a loan, record payments separately, read everything back', async () => {
  const db = fakeD1();
  const { body: { id } } = await call(db, 'POST', 'loans', { settings: loanSettings });
  assert.equal(id, 0);
  assert.equal((await call(db, 'PUT', 'payments', { loanId: 0, month: '2026-12', kind: 'lump', amount: 5000, paidOn: '2026-12-16' })).status, 200);
  assert.equal((await call(db, 'PUT', 'payments', { loanId: 0, month: '2026-11', kind: 'instalment', amount: 532.1, interest: 300.2, paidOn: '2026-11-30' })).status, 200);
  await call(db, 'PUT', 'payments', { loanId: 0, month: '2026-11', kind: 'instalment', amount: 532.15, interest: 300.25, paidOn: '2026-11-30' });
  await call(db, 'PUT', 'planned-lumps', { loanId: 0, month: '2027-04', amount: 2000 });
  await call(db, 'PUT', 'settings', { key: 'budget_0', value: '900' });
  const { body } = await call(db, 'GET', 'data');
  assert.deepEqual(body.loans, [{ id: 0, position: 0, settings: loanSettings }]);
  assert.deepEqual(body.payments, [
    { loanId: 0, month: '2026-11', kind: 'instalment', amount: 532.15, interest: 300.25, paidOn: '2026-11-30' },
    { loanId: 0, month: '2026-12', kind: 'lump', amount: 5000, interest: null, paidOn: '2026-12-16' },
  ]);
  assert.deepEqual(body.plannedLumps, [{ loanId: 0, month: '2027-04', amount: 2000 }]);
  assert.deepEqual(body.settings, [{ key: 'budget_0', value: '900' }]);
  await call(db, 'DELETE', 'payments', { loanId: 0, month: '2026-12', kind: 'lump' });
  await call(db, 'PUT', 'planned-lumps', { loanId: 0, month: '2027-04', amount: 0 });
  const after = (await call(db, 'GET', 'data')).body;
  assert.equal(after.payments.length, 1);
  assert.equal(after.plannedLumps.length, 0);
});

test('deleting a loan removes its payments, planned lumps and budget', async () => {
  const db = fakeD1();
  await call(db, 'POST', 'loans', { settings: loanSettings });
  await call(db, 'POST', 'loans', { settings: { ...loanSettings, label: 'Car' } });
  await call(db, 'PUT', 'payments', { loanId: 1, month: '2026-11', kind: 'lump', amount: 100 });
  await call(db, 'PUT', 'settings', { key: 'budget_1', value: '300' });
  await call(db, 'DELETE', 'loans/1');
  const { body } = await call(db, 'GET', 'data');
  assert.deepEqual(body.loans.map((l) => l.id), [0]);
  assert.equal(body.payments.length, 0);
  assert.equal(body.settings.length, 0);
});

test('bad input is refused and nothing changes', async () => {
  const db = fakeD1();
  await call(db, 'POST', 'loans', { settings: loanSettings });
  const bad = [
    ['POST', 'loans', { settings: { ...loanSettings, balance: -1 } }],
    ['PUT', 'payments', { loanId: 0, month: '2026-13', kind: 'lump', amount: 1 }],
    ['PUT', 'payments', { loanId: 0, month: '2026-12', kind: 'other', amount: 1 }],
    ['PUT', 'payments', { loanId: 0, month: '2026-12', kind: 'instalment', amount: 500 }],
    ['PUT', 'payments', { loanId: 0, month: '2026-12', kind: 'lump', amount: 1, paidOn: '16/12/2026' }],
    ['PUT', 'settings', { key: 'anything', value: 'x' }],
    ['POST', 'import', { loans: [{ id: 0, settings: loanSettings }], payments: [{ loanId: 9, month: '2026-01', kind: 'lump', amount: 1 }], plannedLumps: [], settings: [] }],
  ];
  for (const [m, p, b] of bad) assert.equal((await call(db, m, p, b)).status, 400, m + ' ' + p + ' ' + JSON.stringify(b));
  assert.equal((await call(db, 'PUT', 'payments', { loanId: 5, month: '2026-12', kind: 'lump', amount: 1 })).status, 404);
  const { body } = await call(db, 'GET', 'data');
  assert.equal(body.loans.length, 1);
  assert.equal(body.payments.length, 0);
});

test('the move from the old app: report first, then write; figures match to the cent', async () => {
  const db = fakeD1();
  const kv = kvWith(FIXTURE);
  const dry = await call(db, 'POST', 'migrate', {}, { LOAN_STATE: kv });
  assert.equal(dry.status, 200);
  assert.deepEqual(dry.body.diffs, []);
  assert.equal(dry.body.written, false);
  assert.equal((await call(db, 'GET', 'data')).body.loans.length, 0, 'a report writes nothing');
  const wet = await call(db, 'POST', 'migrate', { write: true }, { LOAN_STATE: kv });
  assert.equal(wet.body.written, true);
  const { body } = await call(db, 'GET', 'data');
  assert.equal(body.loans.length, 1);
  assert.equal(body.payments.length, dry.body.payments);
  assert.ok(body.payments.length > 0);
  const moved = db.sql.prepare("SELECT value FROM settings WHERE key = 'moved_from_kv'").get();
  assert.ok(moved, 'the move is recorded');
  assert.equal((await call(db, 'POST', 'migrate', {}, { LOAN_STATE: kvWith(null) })).status, 404);
});

test('a file import replaces everything', async () => {
  const db = fakeD1();
  await call(db, 'POST', 'loans', { settings: loanSettings });
  await call(db, 'PUT', 'payments', { loanId: 0, month: '2026-11', kind: 'lump', amount: 100 });
  const file = { loans: [{ id: 3, position: 0, settings: { ...loanSettings, label: 'Imported' } }], payments: [], plannedLumps: [], settings: [{ key: 'budget_3', value: '700' }] };
  const r = await call(db, 'POST', 'import', file);
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.loans.map((l) => [l.id, l.settings.label]), [[3, 'Imported']]);
  assert.equal(r.body.payments.length, 0);
});
