import { eur, mon } from '../format.js';

// Placeholder until the control center (ASTRO-138).
export default function LoanPage({ view, onEdit }) {
  return (
    <div className="grid">
      <div className="panel">
        <div className="panel-head">
          <div className="panel-title"><span className="dot" style={{ background: view.color }} /> {view.label}</div>
          <button className="btn" onClick={onEdit}>Edit loan</button>
        </div>
        <div className="grid cols-3">
          <div><div className="sub">Outstanding</div><div className="big">{eur(view.outstanding)}</div></div>
          <div><div className="sub">Debt-free</div><div className="big">{mon(view.payoffMonth)}</div></div>
          <div><div className="sub">Interest saved</div><div className="big good">{eur(view.interestSaved)}</div></div>
        </div>
      </div>
      <div className="panel empty">The full control center for this loan comes in the next step.</div>
    </div>
  );
}
