-- Loan Tracker v2 database (ASTRO-136). One person's data; the Access lock decides who gets in.

CREATE TABLE IF NOT EXISTS loans (
  id         INTEGER PRIMARY KEY,
  position   INTEGER NOT NULL,
  settings   TEXT    NOT NULL,          -- the loan's settings as JSON (balance, term, rates, lumps, target...)
  updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Every payment is its own row. kind 'instalment' has interest; kind 'lump' does not.
CREATE TABLE IF NOT EXISTS payments (
  loan_id  INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  month    TEXT    NOT NULL,            -- schedule month, YYYY-MM
  kind     TEXT    NOT NULL CHECK (kind IN ('instalment', 'lump')),
  amount   REAL    NOT NULL CHECK (amount >= 0),
  interest REAL,
  paid_on  TEXT,                        -- date paid, YYYY-MM-DD; empty for payments moved from the old app
  PRIMARY KEY (loan_id, month, kind)
);

-- One-time extra payments planned for later months.
CREATE TABLE IF NOT EXISTS planned_lumps (
  loan_id INTEGER NOT NULL REFERENCES loans(id) ON DELETE CASCADE,
  month   TEXT    NOT NULL,
  amount  REAL    NOT NULL CHECK (amount > 0),
  PRIMARY KEY (loan_id, month)
);

-- budget_total, budget_alloc (JSON), budget_<loanId>, and the move-from-KV record.
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
