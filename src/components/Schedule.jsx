import { useState } from 'react';
import { annualSchedule, ledger, todayKey, apr } from '../model.js';
import { APR_NOTE } from './Dashboard.jsx';
import { eur2, mon, pct } from '../format.js';

const shortDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null);

// Payment schedule for one loan, as a ledger: one line per payment with the balance after it.
export default function Schedule({ view, data, onPay, onPlanExtra, onClose }) {
  const [mode, setMode] = useState('months');
  const [showPaid, setShowPaid] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const tk = todayKey();
  const planned = {};
  data.plannedLumps.filter((p) => p.loanId === view.id).forEach((p) => { planned[p.month] = p.amount; });


  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width: 'min(1100px, 100%)' }} role="dialog" aria-label="Payment schedule">
        <div className="panel-head">
          <h2 style={{ margin: 0 }}><span className="dot" style={{ background: view.color }} /> {view.label} · schedule</h2>
          <div className="row">
            <button className={'tab' + (mode === 'months' ? ' active' : '')} onClick={() => setMode('months')}>Months</button>
            <button className={'tab' + (mode === 'years' ? ' active' : '')} onClick={() => setMode('years')}>Years</button>
            <button className="btn" onClick={onClose}>Close</button>
          </div>
        </div>

        {mode === 'years' ? <Years view={view} /> : <Ledger view={view} data={data} tk={tk} showPaid={showPaid} setShowPaid={setShowPaid} showAll={showAll} setShowAll={setShowAll} onPay={onPay} onPlanExtra={onPlanExtra} planned={planned} />}
      </div>
    </div>
  );
}

function Years({ view }) {
  const years = annualSchedule([view]);
  const t = years.reduce((a, y) => ({ inst: a.inst + y.inst, interest: a.interest + y.interest, principal: a.principal + y.principal, lumps: a.lumps + y.lumps }), { inst: 0, interest: 0, principal: 0, lumps: 0 });
  return (
    <div className="tbl-wrap">
      <table>
        <thead><tr><th>Year</th><th className="num">Instalments</th><th className="num">Interest</th><th className="num">Principal</th><th className="num">Extras and pay-offs</th><th className="num">Total paid</th><th className="num">Balance at year end</th></tr></thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}><td>{y.year}</td><td className="num">{eur2(y.inst)}</td><td className="num muted">{eur2(y.interest)}</td><td className="num">{eur2(y.principal)}</td><td className="num accent">{eur2(y.lumps)}</td><td className="num">{eur2(y.inst + y.lumps)}</td><td className="num">{eur2(y.balance)}</td></tr>
          ))}
        </tbody>
        <tfoot><tr><td>Total</td><td className="num">{eur2(t.inst)}</td><td className="num">{eur2(t.interest)}</td><td className="num">{eur2(t.principal)}</td><td className="num">{eur2(t.lumps)}</td><td className="num">{eur2(t.inst + t.lumps)}</td><td className="num" title={APR_NOTE}>ΣΕΠΠΕ {pct(apr([view]), 2)}</td></tr></tfoot>
      </table>
    </div>
  );
}

const KIND = { instalment: 'Instalment', lump: 'Extra payment', payoff: 'Pay off the rest' };

function Ledger({ view, data, tk, showPaid, setShowPaid, showAll, setShowAll, onPay, onPlanExtra, planned }) {
  const { entries, todayAfter, balanceNow } = ledger(view, data);
  const paid = entries.slice(0, todayAfter + 1);
  const open = entries.slice(todayAfter + 1);
  const shownOpen = showAll ? open : open.slice(0, 36);
  const line = (e, i) => {
    const overdue = !e.paid && e.kind !== 'lump' && e.month < tk;
    const payKind = e.kind === 'lump' ? 'lump' : 'instalment';
    const date = e.paid && e.paidOn ? shortDate(e.paidOn) + ' ' + e.paidOn.slice(0, 4) : mon(e.month);
    return (
      <tr key={e.month + e.kind + i} className={'ledger-' + e.kind + (e.paid ? ' ledger-paid' : '')}>
        <td>{date}</td>
        <td>{KIND[e.kind]}{e.kind === 'lump' && !e.paid && <span className="muted" style={{ fontSize: 12 }}> · {e.fromBudget ? 'from budget' : ''}{e.fromBudget && e.oneOff ? ' + ' : ''}{e.oneOff ? 'one-off' : ''}</span>}</td>
        <td className="num">{eur2(e.amount)}</td>
        <td className="num muted">{e.interest ? eur2(e.interest) : '—'}</td>
        <td className="num">{eur2(e.principal)}</td>
        <td className="num"><strong>{eur2(e.balance)}</strong></td>
        <td>
          {e.kind === 'payoff' ? <span className="pill warn">{e.paid ? 'Paid' : 'Planned'}</span>
            : e.paid ? <button className="pill good" onClick={() => onPay(payKind, e.row, findPay(data, view.id, e.month, payKind))}>Paid{e.paidOn ? ' ' + shortDate(e.paidOn) : ''}</button>
              : <button className={'pill ' + (overdue ? 'bad' : '')} onClick={() => onPay(payKind, e.row, null)}>{overdue ? 'Overdue · mark paid' : 'Mark paid'}</button>}
          {e.kind === 'instalment' && !e.paid && !(e.row && e.row.lumpPaid) && (
            <button className="link" style={{ marginLeft: 8, fontSize: 12 }} onClick={() => onPlanExtra(e.month, planned[e.month] || 0)}>{planned[e.month] ? 'Change one-off' : '+ One-off extra'}</button>
          )}
        </td>
      </tr>
    );
  };
  return (
    <>
      <div className="row" style={{ margin: '4px 0 8px' }}>
        <button className="link" onClick={() => setShowPaid(!showPaid)}>{showPaid ? 'Hide' : 'Show'} {paid.length} paid lines</button>
      </div>
      <div className="tbl-wrap">
        <table className="ledger">
          <thead>
            <tr><th>Date</th><th>Payment</th><th className="num">Amount</th><th className="num">Interest</th><th className="num">Principal</th><th className="num">Balance after</th><th>Status</th></tr>
          </thead>
          <tbody>
            {!showPaid && <tr className="ledger-opening"><td colSpan="5">Balance at the start · {mon(view.sched[0] && view.sched[0].month)}</td><td className="num">{eur2(view.loan.balance)}</td><td /></tr>}
            {showPaid && paid.map(line)}
            <tr className="ledger-today"><td colSpan="5">Today · {mon(tk)} · balance now</td><td className="num"><strong>{eur2(balanceNow)}</strong></td><td /></tr>
            {shownOpen.map(line)}
          </tbody>
        </table>
      </div>
      {open.length > 36 && <div className="row" style={{ marginTop: 8 }}><button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show the next 36 lines only' : 'Show all ' + open.length + ' remaining lines'}</button></div>}
    </>
  );
}

function findPay(data, loanId, month, kind) {
  return data.payments.find((p) => p.loanId === loanId && p.month === month && p.kind === kind) || null;
}
