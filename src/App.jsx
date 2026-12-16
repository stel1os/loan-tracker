import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { computeAll } from './model.js';
import { bundleToRecords } from './records.js';
import Dashboard from './components/Dashboard.jsx';
import LoanPage from './components/LoanPage.jsx';
import LoanForm from './components/LoanForm.jsx';
import Help from './components/Help.jsx';

const VERSION = '2.0.0';

export default function App() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine !== false);
  const [view, setView] = useState('dashboard');
  const [modal, setModal] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const fileInput = useRef(null);

  const reload = useCallback(async () => {
    try { setData(await api.load()); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    const on = () => { setOnline(true); reload(); };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, [reload]);

  const views = useMemo(() => (data ? computeAll(data) : []), [data]);
  const current = typeof view === 'number' ? views.find((v) => v.id === view) : null;
  useEffect(() => { if (typeof view === 'number' && data && !current) setView('dashboard'); }, [view, data, current]);

  // Runs a change, then reloads; shows the reason if it fails.
  const run = async (fn, okText) => {
    try { await fn(); await reload(); setError(null); if (okText) setNotice(okText); return true; }
    catch (e) { setError(e.message); return false; }
  };

  // Stelios + Rena make the monthly budget; the engine reads the total.
  const saveBudget = (stelios, rena, alloc) => run(async () => {
    await api.saveSetting('budget_stelios', String(stelios));
    await api.saveSetting('budget_rena', String(rena));
    await api.saveSetting('budget_total', String((stelios || 0) + (rena || 0)));
    await api.saveSetting('budget_alloc', JSON.stringify(alloc));
  }, 'Budget saved.');

  // Cash on hand in a lump month: each open loan's share becomes that month's one-off extra payment.
  const fillExtras = (month, cash, split) => run(async () => {
    await api.saveSetting('extras_' + month, String(cash));
    for (const s of split) {
      if (s.paid || !s.inSchedule) continue;
      await api.savePlannedLump({ loanId: s.id, month, amount: s.share });
    }
  }, 'Extra payments filled in. Mark each one paid when it leaves your account.');

  const saveLoan = async (id, settings) => {
    const ok = await run(async () => {
      if (id == null) {
        const r = await api.addLoan(settings);
        // A new loan starts with 0% of the shared budget; set its share on the Dashboard.
        const alloc = JSON.parse((data.settings.find((s) => s.key === 'budget_alloc') || {}).value || 'null');
        if (alloc) await api.saveSetting('budget_alloc', JSON.stringify({ ...alloc, [String(r.id)]: 0 }));
      } else await api.saveLoan(id, settings);
    }, 'Loan saved.');
    if (ok) setModal(null);
  };

  const deleteLoan = async (id) => {
    const ok = await run(async () => {
      await api.deleteLoan(id);
      const alloc = JSON.parse((data.settings.find((s) => s.key === 'budget_alloc') || {}).value || 'null');
      if (alloc) {
        const freed = alloc[String(id)] || 0;
        delete alloc[String(id)];
        const keys = Object.keys(alloc);
        if (keys.length) { alloc[keys[0]] += freed; await api.saveSetting('budget_alloc', JSON.stringify(alloc)); }
      }
    }, 'Loan deleted.');
    if (ok) { setModal(null); setView('dashboard'); }
  };

  const exportFile = () => {
    const file = { app: 'loan-tracker', format: 2, exportedAt: new Date().toISOString(), ...data };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'loan-tracker-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    URL.revokeObjectURL(url);
    setMenuOpen(false);
  };

  const importFile = async (file) => {
    if (!file) return;
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { setError('That file is not a Loan Tracker backup.'); return; }
    let records;
    try {
      records = parsed && parsed.format === 2 ? { loans: parsed.loans, payments: parsed.payments, plannedLumps: parsed.plannedLumps, settings: parsed.settings }
        : parsed && typeof parsed.lt_loans === 'string' ? bundleToRecords(parsed) : null;
    } catch { records = null; }
    if (!records) { setError('That file is not a Loan Tracker backup.'); return; }
    setModal({ type: 'import', records, name: file.name });
  };

  if (!data) {
    return error
      ? <main><div className="banner error"><span>{error}</span><button onClick={reload}>Try again</button></div></main>
      : <div className="loading">Loading your loans…</div>;
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">Loan Tracker<small>v{VERSION}</small></div>
        <nav className="tabs">
          <button className={'tab' + (view === 'dashboard' ? ' active' : '')} onClick={() => setView('dashboard')}>Dashboard</button>
          {views.map((v) => (
            <button key={v.id} className={'tab' + (view === v.id ? ' active' : '')} onClick={() => setView(v.id)}>
              <span className="dot" style={{ background: v.color }} />{v.label}
            </button>
          ))}
        </nav>
        <div className="menu">
          <button className="icon-btn" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">···</button>
          {menuOpen && (
            <div className="menu-list" onMouseLeave={() => setMenuOpen(false)}>
              <button onClick={() => { setMenuOpen(false); setModal({ type: 'loan' }); }}>Add a loan</button>
              <button onClick={exportFile}>Export to a file</button>
              <button onClick={() => { setMenuOpen(false); fileInput.current.click(); }}>Import from a file</button>
              <button onClick={() => { setMenuOpen(false); setModal({ type: 'help' }); }}>Help</button>
            </div>
          )}
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={(e) => { importFile(e.target.files[0]); e.target.value = ''; }} />
        </div>
      </header>

      <main>
        {!online && <div className="banner warn"><span>You are offline. Changes can't be saved until the connection is back.</span></div>}
        {error && <div className="banner error"><span>{error}</span><button onClick={() => setError(null)}>Dismiss</button></div>}
        {notice && !error && <div className="banner ok"><span>{notice}</span><button onClick={() => setNotice(null)}>Dismiss</button></div>}

        {current
          ? <LoanPage view={current} data={data} onEdit={() => setModal({ type: 'loan', id: current.id })}
              onSavePayment={(p) => run(() => api.savePayment(p), 'Payment saved.')}
              onDeletePayment={(p) => run(() => api.deletePayment(p), 'Payment marked as not paid.')}
              onSavePlannedLump={(p) => run(() => api.savePlannedLump(p), 'Extra payment planned.')} />
          : <Dashboard views={views} data={data} onOpenLoan={setView} onEditLoan={(id) => setModal({ type: 'loan', id })}
              onAddLoan={() => setModal({ type: 'loan' })} onSaveBudget={saveBudget} onFillExtras={fillExtras} />}
      </main>

      {modal && modal.type === 'loan' && (
        <LoanForm
          existing={modal.id != null ? (views.find((v) => v.id === modal.id) || {}).loan : null}
          onSave={(s) => saveLoan(modal.id, s)}
          onDelete={modal.id != null ? () => deleteLoan(modal.id) : null}
          onClose={() => setModal(null)}
        />
      )}
      {modal && modal.type === 'help' && <Help onClose={() => setModal(null)} />}
      {modal && modal.type === 'import' && (
        <div className="modal-bg">
          <div className="modal">
            <h2>Replace everything with this file?</h2>
            <p>{modal.name}: {modal.records.loans.length} loans, {modal.records.payments.length} payments.</p>
            <p>Your current loans and payments will be replaced. Export first if you want to keep a copy.</p>
            <div className="modal-actions">
              <span />
              <div className="row">
                <button className="btn" onClick={() => setModal(null)}>Cancel</button>
                <button className="btn primary" onClick={async () => { if (await run(() => api.importAll(modal.records), 'Import done.')) { setModal(null); setView('dashboard'); } }}>Replace</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
