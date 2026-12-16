import { useEffect, useState } from 'react';
import { budgetState } from '../model.js';
import { redistributeBudgetAlloc } from '../engine.js';
import { eur } from '../format.js';

// Total monthly budget, split across loans in %. Anything above the regular instalments builds up
// and is paid as the auto annual lump. Changes are tried here and saved with Save.
export default function BudgetPanel({ views, data, onSave }) {
  const saved = budgetState(data, views);
  const [total, setTotal] = useState(saved.total);
  const [alloc, setAlloc] = useState(saved.alloc);
  const key = JSON.stringify(saved);
  useEffect(() => { setTotal(saved.total); setAlloc(saved.alloc); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const changed = total !== saved.total || JSON.stringify(alloc) !== JSON.stringify(saved.alloc);
  const regular = views.reduce((s, v) => s + (v.next ? v.next.inst : 0), 0);

  return (
    <div className="panel">
      <div className="panel-head">
        <div className="panel-title">Monthly budget</div>
        {changed && (
          <div className="row">
            <button className="btn" onClick={() => { setTotal(saved.total); setAlloc(saved.alloc); }}>Undo</button>
            <button className="btn primary" onClick={() => onSave(total, alloc)}>Save</button>
          </div>
        )}
      </div>
      <div className="row" style={{ marginBottom: 8 }}>
        <input type="number" min="0" step="10" value={total} onChange={(e) => setTotal(Math.max(0, parseFloat(e.target.value) || 0))} style={{ width: 120 }} />
        <span className="muted">€ a month in total · regular instalments now {eur(regular)}</span>
      </div>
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
      <div className="sub" style={{ marginTop: 8 }}>The part above each loan's instalment builds up and is paid as that loan's annual extra payment, in the months set on the loan.</div>
    </div>
  );
}
