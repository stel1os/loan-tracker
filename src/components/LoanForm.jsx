import { useState } from 'react';
import { monthName } from '../format.js';

const blank = {
  label: '', balance: '', months: '', annualRate: '', levy: '0.12', rateType: 'fixed', startMonth: '', startYear: '',
  fixedPeriodMonths: '', postFixedRate: '', lumpEnabled: false, lumpMonths: [], lumpEffect: 'reduce-installment',
  balloonEnabled: false, balloonThreshold: '', targetPayoffDate: '',
};

function toForm(s) {
  if (!s) return { ...blank };
  const f = { ...blank };
  Object.keys(blank).forEach((k) => { if (s[k] != null) f[k] = typeof blank[k] === 'string' ? String(s[k]) : s[k]; });
  f.lumpMonths = Array.isArray(s.lumpMonths) ? s.lumpMonths : [];
  f.lumpEnabled = s.lumpEnabled !== false && f.lumpMonths.length > 0;
  return f;
}

// Turns the form into loan settings, or returns {errors}.
function toSettings(f, existing) {
  const errors = {};
  const num = (v) => parseFloat(v);
  const balance = num(f.balance), months = parseInt(f.months, 10), annualRate = num(f.annualRate);
  const startMonth = parseInt(f.startMonth, 10), startYear = parseInt(f.startYear, 10);
  if (!(balance > 0)) errors.balance = 'Enter the balance at the start, more than 0.';
  if (!(months > 0)) errors.months = 'Enter the remaining months, 1 or more.';
  if (!(annualRate > 0)) errors.annualRate = 'Enter the yearly rate, more than 0.';
  if (!(startMonth >= 1 && startMonth <= 12) || !(startYear > 1990)) errors.start = 'Choose the start month and year.';
  if (f.balloonEnabled && !(num(f.balloonThreshold) > 0)) errors.balloon = 'Enter the balance at which you pay off the rest.';
  if (f.lumpEnabled && !f.lumpMonths.length) errors.lump = 'Choose at least one month for the annual extra payment.';
  if (f.targetPayoffDate && !/^\d{4}-\d{2}$/.test(f.targetPayoffDate)) errors.target = 'Choose a month.';
  if (Object.keys(errors).length) return { errors };
  const fixed = f.rateType === 'fixed';
  return {
    settings: {
      ...(existing || {}),
      label: f.label.trim() || (existing && existing.label) || 'Loan',
      balance, months, annualRate, levy: num(f.levy) || 0, rateType: f.rateType, startMonth, startYear,
      fixedPeriodMonths: fixed ? parseInt(f.fixedPeriodMonths, 10) || 0 : 0,
      postFixedRate: fixed ? num(f.postFixedRate) || null : null,
      lumpEnabled: !!f.lumpEnabled, lumpMonths: f.lumpMonths.slice().sort((a, b) => a - b), lumpEffect: f.lumpEffect,
      balloonEnabled: !!f.balloonEnabled, balloonThreshold: num(f.balloonThreshold) || 0,
      targetPayoffDate: f.targetPayoffDate || null,
    },
  };
}

export default function LoanForm({ existing, onSave, onDelete, onClose }) {
  const [f, setF] = useState(toForm(existing));
  const [errors, setErrors] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const toggleMonth = (m) => setF({ ...f, lumpMonths: f.lumpMonths.includes(m) ? f.lumpMonths.filter((x) => x !== m) : [...f.lumpMonths, m] });
  const save = () => {
    const r = toSettings(f, existing);
    if (r.errors) { setErrors(r.errors); return; }
    onSave(r.settings);
  };
  const Err = ({ k }) => (errors[k] ? <span className="field-err">{errors[k]}</span> : null);

  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={existing ? 'Edit loan' : 'Add loan'}>
        <h2>{existing ? 'Edit ' + (existing.label || 'loan') : 'Add a loan'}</h2>
        <div className="grid cols-3">
          <label className="field span-2">Name<input type="text" value={f.label} onChange={set('label')} placeholder="e.g. Home loan" /></label>
          <label className="field">Balance at start (€)<input type="number" value={f.balance} onChange={set('balance')} step="0.01" /><Err k="balance" /></label>
          <label className="field">Months left at start<input type="number" value={f.months} onChange={set('months')} /><Err k="months" /></label>
          <label className="field">Start month
            <select value={f.startMonth} onChange={set('startMonth')}>
              <option value="">—</option>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{monthName(i + 1)}</option>)}
            </select>
            <Err k="start" />
          </label>
          <label className="field">Start year<input type="number" value={f.startYear} onChange={set('startYear')} /></label>
        </div>

        <h3>Interest</h3>
        <div className="grid cols-3">
          <label className="field">Yearly rate (%)<input type="number" value={f.annualRate} onChange={set('annualRate')} step="0.01" /><Err k="annualRate" /></label>
          <label className="field">Law 128/75 contribution (%)<input type="number" value={f.levy} onChange={set('levy')} step="0.01" /></label>
          <label className="field">Rate type
            <select value={f.rateType} onChange={set('rateType')}><option value="fixed">Fixed</option><option value="variable">Variable</option></select>
          </label>
          {f.rateType === 'fixed' && <>
            <label className="field">Fixed for (months)<input type="number" value={f.fixedPeriodMonths} onChange={set('fixedPeriodMonths')} /></label>
            <label className="field">Rate after the fixed period (%)<input type="number" value={f.postFixedRate} onChange={set('postFixedRate')} step="0.01" /></label>
          </>}
        </div>

        <h3>Extra payments</h3>
        <label className="checks"><label><input type="checkbox" checked={f.lumpEnabled} onChange={set('lumpEnabled')} /> Pay the budget surplus as an annual extra payment</label></label>
        {f.lumpEnabled && <>
          <div className="checks" style={{ margin: '8px 0' }}>
            {Array.from({ length: 12 }, (_, i) => (
              <label key={i}><input type="checkbox" checked={f.lumpMonths.includes(i + 1)} onChange={() => toggleMonth(i + 1)} /> {monthName(i + 1)}</label>
            ))}
          </div>
          <Err k="lump" />
        </>}
        <div className="grid cols-3" style={{ marginTop: 8 }}>
          <label className="field span-2">After an extra payment
            <select value={f.lumpEffect} onChange={set('lumpEffect')}>
              <option value="reduce-installment">Lower the instalment, same end date</option>
              <option value="reduce-duration">Keep the instalment, finish sooner</option>
            </select>
          </label>
          <label className="field">Target debt-free month<input type="month" value={f.targetPayoffDate} onChange={set('targetPayoffDate')} /><Err k="target" /></label>
        </div>

        <h3>Pay off the rest early</h3>
        <label className="checks"><label><input type="checkbox" checked={f.balloonEnabled} onChange={set('balloonEnabled')} /> Pay off the remaining balance once it falls below a set amount</label></label>
        {f.balloonEnabled && (
          <label className="field" style={{ marginTop: 8, maxWidth: 240 }}>Pay off when the balance is below (€)
            <input type="number" value={f.balloonThreshold} onChange={set('balloonThreshold')} /><Err k="balloon" />
          </label>
        )}

        <div className="modal-actions">
          <div>
            {existing && onDelete && (confirmDelete
              ? <span className="row"><span className="bad">Delete this loan and all its payments?</span><button className="btn danger" onClick={onDelete}>Yes, delete</button><button className="btn" onClick={() => setConfirmDelete(false)}>No</button></span>
              : <button className="btn danger" onClick={() => setConfirmDelete(true)}>Delete loan</button>)}
          </div>
          <div className="row">
            <button className="btn" onClick={onClose}>Cancel</button>
            <button className="btn primary" onClick={save}>Save</button>
          </div>
        </div>
      </div>
    </div>
  );
}
