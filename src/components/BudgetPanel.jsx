import { useEffect, useMemo, useState } from 'react';
import { budgetState, budgetEntries, extrasSplit, nextLumpMonth, todayKey } from '../model.js';
import { redistributeBudgetAlloc } from '../engine.js';
import { eur, eur2, mon } from '../format.js';

// Monthly budget = Stelios + Rena, split across loans in %. The part above each loan's instalment builds up
// and is paid as that loan's annual extra payment. In a lump month, cash on hand ("extras") is split the same
// way and filled in as that month's extra payments.
export default function BudgetPanel({ views, data, onSave, onFillExtras }) {
  const saved = budgetState(data, views);
  const savedEntries = budgetEntries(data);
  const [stelios, setStelios] = useState(savedEntries.stelios);
  const [rena, setRena] = useState(savedEntries.rena);
  const [alloc, setAlloc] = useState(saved.alloc);
  const key = JSON.stringify([saved, savedEntries]);
  useEffect(() => { setStelios(savedEntries.stelios); setRena(savedEntries.rena); setAlloc(saved.alloc); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = (stelios || 0) + (rena || 0);
  const changed = stelios !== savedEntries.stelios || rena !== savedEntries.rena || JSON.stringify(alloc) !== JSON.stringify(saved.alloc);
  const regular = views.reduce((s, v) => s + (v.next ? v.next.inst : 0), 0);

  const tk = todayKey();
  const lumpMonths = useMemo(() => {
    const set = new Set();
    views.forEach((v) => v.sched.forEach((s) => { if (s.month >= tk && (s.lump || 0) > 0 && !s.confirmed && !s.lumpPaid) set.add(s.month); }));
    return [...set].sort().slice(0, 12);
  }, [views, tk]);
  const [month, setMonth] = useState(() => nextLumpMonth(views, tk));
  const savedCash = (data.settings.find((s) => s.key === 'extras_' + month) || {}).value;
  const [cash, setCash] = useState(savedCash != null ? String(savedCash) : '');
  useEffect(() => { setCash(savedCash != null ? String(savedCash) : ''); }, [month, savedCash]);
  const split = month ? extrasSplit(views, saved.alloc, month, Math.max(0, parseFloat(cash) || 0), data.plannedLumps) : [];
  const num = (setter) => (e) => setter(Math.max(0, parseFloat(e.target.value) || 0));

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">Monthly budget</div>
        {changed && (
          <div className="row">
            <button className="btn" onClick={() => { setStelios(savedEntries.stelios); setRena(savedEntries.rena); setAlloc(saved.alloc); }}>Undo</button>
            <button className="btn primary" onClick={() => onSave(stelios, rena, alloc)}>Save</button>
          </div>
        )}
      </div>
      <div className="row" style={{ marginBottom: 8, gap: 12 }}>
        <label className="field">Stelios<input type="number" min="0" step="10" value={stelios} onChange={num(setStelios)} style={{ width: 110 }} /></label>
        <label className="field">Rena<input type="number" min="0" step="10" value={rena} onChange={num(setRena)} style={{ width: 110 }} /></label>
        <div className="field"><span>Total a month</span><strong className="big" style={{ fontSize: 22 }}>{eur(total)}</strong></div>
      </div>
      <div className="sub" style={{ marginBottom: 8 }}>Regular instalments now {eur(regular)} a month. The rest builds up for the annual extra payments.</div>
      {views.length > 1 && views.map((v) => {
        const p = alloc[String(v.id)] || 0;
        return (
          <div className="alloc-row" key={v.id}>
            <span><span className="dot" style={{ background: v.color }} /> {v.label}</span>
            <input type="range" min="0" max="100" value={p} onChange={(e) => setAlloc(redistributeBudgetAlloc(alloc, v.id, parseInt(e.target.value, 10)))} />
            <span className="num">{p}%</span>
            <span className="num muted">{eur(total * p / 100)}</span>
          </div>
        );
      })}

      {month && (
        <div className="extras">
          <div className="panel-head" style={{ marginTop: 14 }}>
            <div className="panel-title">Extras in a lump month</div>
            <select value={month} onChange={(e) => setMonth(e.target.value)}>
              {lumpMonths.map((m) => <option key={m} value={m}>{mon(m)}</option>)}
            </select>
          </div>
          <div className="row" style={{ marginBottom: 8 }}>
            <label className="field">Cash on hand (€)<input type="number" min="0" step="10" value={cash} onChange={(e) => setCash(e.target.value)} style={{ width: 130 }} placeholder="0" /></label>
            <span className="sub">split {views.map((v) => (saved.alloc[String(v.id)] || 0) + '%').join(' / ')}, like the budget</span>
          </div>
          <table>
            <thead><tr><th>Loan</th><th className="num">From budget</th><th className="num">+ Extras</th><th className="num">Extra payment</th></tr></thead>
            <tbody>
              {split.map((s) => (
                <tr key={s.id}>
                  <td><span className="dot" style={{ background: s.color }} /> {s.label}</td>
                  {s.paid ? <td colSpan="3" className="num good">already paid this month</td>
                    : !s.inSchedule ? <td colSpan="3" className="num muted">not in its schedule</td>
                      : <><td className="num">{eur2(s.fromBudget)}</td><td className="num accent">{eur2(s.share)}</td><td className="num"><strong>{eur2(s.total)}</strong></td></>}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row" style={{ marginTop: 10, justifyContent: 'flex-end' }}>
            <button className="btn primary" disabled={!split.some((s) => !s.paid && s.inSchedule)}
              onClick={() => onFillExtras(month, Math.max(0, parseFloat(cash) || 0), split)}>Fill in {mon(month)} extra payments</button>
          </div>
        </div>
      )}
    </div>
  );
}
