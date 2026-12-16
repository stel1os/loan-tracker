import { useState } from 'react';
import { mon } from '../format.js';

const today = () => new Date().toISOString().slice(0, 10);

// Record an instalment or an extra payment as paid. `planned` holds the planned amounts to start from.
export default function PaymentForm({ kind, month, planned, existing, onSave, onDelete, onClose }) {
  const [paidOn, setPaidOn] = useState((existing && existing.paidOn) || today());
  const [amount, setAmount] = useState(String(existing ? existing.amount : (planned.amount || 0).toFixed(2)));
  const [interest, setInterest] = useState(String(existing ? existing.interest : (planned.interest || 0).toFixed(2)));
  const [err, setErr] = useState(null);
  const isInst = kind === 'instalment';

  const save = () => {
    const a = parseFloat(amount), i = parseFloat(interest);
    if (!(a >= 0)) { setErr('Enter the amount paid.'); return; }
    if (isInst && !(i >= 0)) { setErr('Enter the interest part, as on your bank statement.'); return; }
    if (isInst && i > a) { setErr('The interest part cannot be more than the instalment.'); return; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn)) { setErr('Choose the date you paid.'); return; }
    onSave({ kind, month, amount: +a.toFixed(2), interest: isInst ? +i.toFixed(2) : null, paidOn });
  };

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(460px, 100%)' }} role="dialog" aria-label="Record a payment">
        <h2>{isInst ? 'Instalment' : 'Extra payment'} · {mon(month)}</h2>
        <p>{existing ? 'Change what was recorded.' : 'Enter what actually left your account. The planned amounts are filled in.'}</p>
        <div className="grid" style={{ gridTemplateColumns: isInst ? '1fr 1fr 1fr' : '1fr 1fr' }}>
          <label className="field">Paid on<input type="date" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></label>
          <label className="field">Amount (€)<input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
          {isInst && <label className="field">Of which interest (€)<input type="number" step="0.01" value={interest} onChange={(e) => setInterest(e.target.value)} /></label>}
        </div>
        {err && <div className="field-err" style={{ marginTop: 8 }}>{err}</div>}
        <div className="modal-actions">
          <div>{existing && <button className="btn danger" onClick={onDelete}>Mark as not paid</button>}</div>
          <div className="row">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={save}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
