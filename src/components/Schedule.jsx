import { useState } from 'react';
import { annualSchedule, todayKey } from '../model.js';
import { eur2, mon } from '../format.js';

const shortDate = (d) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null);

// Payment schedule for one loan: every month, with instalment and extra payment marked paid separately.
export default function Schedule({ view, data, onPay, onPlanExtra, onClose }) {
  const [mode, setMode] = useState('months');
  const [showPaid, setShowPaid] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const tk = todayKey();
  const pays = {};
  data.payments.filter((p) => p.loanId === view.id).forEach((p) => { pays[p.month + '|' + p.kind] = p; });
  const planned = {};
  data.plannedLumps.filter((p) => p.loanId === view.id).forEach((p) => { planned[p.month] = p.amount; });

  const paidRows = view.sched.filter((r) => r.confirmed);
  const open = view.sched.filter((r) => !r.confirmed);
  const rows = [...(showPaid ? paidRows : []), ...(showAll ? open : open.slice(0, 24))];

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

        {mode === 'years' ? <Years view={view} /> : (
          <>
            <div className="row" style={{ margin: '4px 0 8px' }}>
              <button className="link" onClick={() => setShowPaid(!showPaid)}>{showPaid ? 'Hide' : 'Show'} {paidRows.length} paid months</button>
            </div>
            <div className="tbl-wrap">
              <table>
                <thead>
                  <tr><th>Month</th><th className="num">Instalment</th><th className="num">Interest</th><th className="num">Principal</th><th>Instalment status</th><th className="num">Extra payment</th><th>Extra status</th><th className="num">Balance after</th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const ip = pays[r.month + '|instalment'];
                    const lp = pays[r.month + '|lump'];
                    const overdue = !r.confirmed && r.month < tk;
                    const lump = r.lump || 0;
                    const isOneOff = planned[r.month] > 0;
                    return (
                      <tr key={r.month} style={r.month === tk ? { background: 'rgba(167,139,250,.08)' } : undefined}>
                        <td>{mon(r.month)}{r.month === tk && <span className="pill" style={{ marginLeft: 6 }}>now</span>}</td>
                        <td className="num">{eur2(r.inst)}</td>
                        <td className="num muted">{eur2(r.interest)}</td>
                        <td className="num">{eur2(r.principal)}</td>
                        <td>
                          {r.confirmed
                            ? <button className="pill good" onClick={() => onPay('instalment', r, ip)}>Paid{ip && ip.paidOn ? ' ' + shortDate(ip.paidOn) : ''}</button>
                            : <button className={'pill ' + (overdue ? 'bad' : '')} onClick={() => onPay('instalment', r, null)}>{overdue ? 'Overdue · mark paid' : 'Mark paid'}</button>}
                          {r.payoff && <span className="pill warn" style={{ marginLeft: 6 }}>+ pay off {eur2(r.payoffAmt)}</span>}
                        </td>
                        <td className="num accent">{lump > 0 ? eur2(lump) : ''}</td>
                        <td>
                          {lump > 0 && (r.confirmed || r.lumpPaid
                            ? <button className="pill good" onClick={() => onPay('lump', r, lp)}>Paid{lp && lp.paidOn ? ' ' + shortDate(lp.paidOn) : ''}</button>
                            : <span className="row" style={{ gap: 6 }}>
                                <button className="pill" onClick={() => onPay('lump', r, null)}>Mark paid</button>
                                <span className="muted" style={{ fontSize: 12 }}>{r.autoLump ? 'from budget' : ''}{r.autoLump && isOneOff ? ' + ' : ''}{isOneOff ? 'one-off' : ''}</span>
                              </span>)}
                          {!r.confirmed && !r.lumpPaid && (
                            <button className="link" style={{ marginLeft: 8, fontSize: 12 }} onClick={() => onPlanExtra(r.month, planned[r.month] || 0)}>{isOneOff ? 'Change one-off' : '+ One-off'}</button>
                          )}
                        </td>
                        <td className="num">{eur2(r.bal)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {open.length > 24 && <div className="row" style={{ marginTop: 8 }}><button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Show the next 24 months only' : 'Show all ' + open.length + ' remaining months'}</button></div>}
          </>
        )}
      </div>
    </div>
  );
}

function Years({ view }) {
  const years = annualSchedule([view]);
  return (
    <div className="tbl-wrap">
      <table>
        <thead><tr><th>Year</th><th className="num">Instalments</th><th className="num">Interest</th><th className="num">Principal</th><th className="num">Extra payments</th><th className="num">Total paid</th><th className="num">Balance at year end</th></tr></thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}><td>{y.year}</td><td className="num">{eur2(y.inst)}</td><td className="num muted">{eur2(y.interest)}</td><td className="num">{eur2(y.principal)}</td><td className="num accent">{eur2(y.lumps)}</td><td className="num">{eur2(y.inst + y.lumps)}</td><td className="num">{eur2(y.balance)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
