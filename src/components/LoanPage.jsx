import { useMemo, useState } from 'react';
import Gauge from './Gauge.jsx';
import LineChart from './LineChart.jsx';
import Schedule from './Schedule.jsx';
import PaymentForm from './PaymentForm.jsx';
import { loanControl, loanChartSeries, todayKey } from '../model.js';
import { eur, eur2, mon, pct } from '../format.js';

const plural = (n, one, many) => n + ' ' + (Math.abs(n) === 1 ? one : many);
function duration(m) {
  const y = Math.floor(Math.abs(m) / 12), r = Math.abs(m) % 12;
  return [y ? plural(y, 'year', 'years') : '', r ? plural(r, 'month', 'months') : ''].filter(Boolean).join(' ') || '0 months';
}

// The control center for one loan (ASTRO-138).
export default function LoanPage({ view, data, onEdit, onSavePayment, onDeletePayment, onSavePlannedLump }) {
  const tk = todayKey();
  const c = useMemo(() => loanControl(data, view, tk), [data, view, tk]);
  const series = useMemo(() => loanChartSeries(view), [view]);
  const [showSchedule, setShowSchedule] = useState(false);
  const [pay, setPay] = useState(null);
  const [extra, setExtra] = useState(null);

  const chart = useMemo(() => ({
    series: [
      // Chart.js draws the first line on top, so the paid part goes first.
      { label: 'Paid so far', color: '#6ee7b7', data: series.paid, width: 3.5 },
      { label: 'Plan with extras', color: view.color, data: series.plan, fill: true },
      { label: 'Without extras', color: '#9a9ecb', data: series.base, dashed: true, width: 1.5 },
    ],
    markers: [
      c.target && { month: c.target, color: '#fbbf24', label: 'Target' },
      view.fixedEnd && view.fixedEnd !== c.target && { month: view.fixedEnd, color: '#00d4ff', label: 'Fixed rate ends' },
      { month: tk, color: '#ffffff', label: 'Today' },
    ].filter(Boolean),
  }), [series, view, c.target, tk]);

  const openPay = (kind, row, existing) => setPay({
    kind, month: row.month, existing,
    planned: kind === 'instalment' ? { amount: row.inst, interest: row.interest } : { amount: row.lump || 0 },
  });

  const verdict = c.score == null ? null
    : c.monthsAhead > 0 ? { cls: 'good', text: duration(c.monthsAhead) + ' ahead of target' }
    : c.monthsAhead === 0 ? { cls: 'good', text: 'Exactly on target' }
    : { cls: 'warn', text: duration(c.monthsAhead) + ' behind target' };

  const n = c.next;
  const nextDueInst = n ? n.inst + (n.payoff ? n.payoffAmt : 0) : 0;
  const nextDueLump = n && !n.lumpPaid ? n.lump : 0;

  return (
    <div className="grid">
      {/* Next payment */}
      {n && (
        <div className="panel next-bar">
          <div className="row" style={{ gap: 14 }}>
            <span className="panel-title">Next</span>
            <strong>{mon(n.month)}</strong>
            <span>Instalment <strong className="tab-nums">{eur2(nextDueInst)}</strong>{n.payoff && <span className="muted"> incl. pay-off</span>}</span>
            {nextDueLump > 0 && <span>· extra <strong className="tab-nums accent">{eur2(nextDueLump)}</strong></span>}
            {n.lumpPaid && <span className="pill good">extra paid</span>}
            {n.month < tk && <span className="pill bad">overdue</span>}
          </div>
          <div className="row">
            {nextDueLump > 0 && <button className="btn" onClick={() => openPay('lump', { month: n.month, lump: n.lump }, null)}>Extra paid</button>}
            <button className="btn primary" onClick={() => openPay('instalment', { month: n.month, inst: n.inst, interest: n.interest }, null)}>Instalment paid</button>
          </div>
        </div>
      )}

      {/* Verdict */}
      <div className="panel hero verdict">
        <div className="verdict-gauge">
          <Gauge score={c.score} />
          <div className="sub" style={{ textAlign: 'center' }}>on-track score</div>
        </div>
        <div className="verdict-text">
          <div className="panel-title">{view.label} · debt-free</div>
          <div className="big">{mon(c.payoff)}</div>
          <div className="row" style={{ marginTop: 6 }}>
            {verdict && <span className={'pill ' + verdict.cls}>{verdict.text}</span>}
            <span className="pill">Target {mon(c.target)}{c.targetIsFixedEnd ? ' (fixed rate ends)' : ''}</span>
            <span className="pill">Without extras {mon(c.normalEnd)}</span>
          </div>
          <div className="verdict-advice">
            {c.budgetChange == null
              ? (c.target ? 'Turn on annual extra payments for this loan to see what budget reaches the target.' : 'Set a target month on the loan to see how you are doing.')
              : c.budgetChange < 0
                ? <>You could lower this loan's monthly budget by <strong>{eur(-c.budgetChange)}</strong> ({pct(-c.budgetChange / view.budget * 100)}) and still be debt-free by {mon(c.target)}.</>
                : c.budgetChange === 0
                  ? <>Your budget of {eur(view.budget)} a month is exactly what reaches {mon(c.target)}.</>
                  : <>Raise this loan's monthly budget by <strong>{eur(c.budgetChange)}</strong> ({pct(c.budgetChange / (view.budget || 1) * 100)}), to {eur(c.neededBudget)}, to be debt-free by {mon(c.target)}.</>}
          </div>
        </div>
        <div className="verdict-side">
          <div className="kv"><span>Budget now</span><span>{eur(view.budget)}/mo</span></div>
          <div className="kv"><span>Extras paid so far</span><span>{eur(c.extrasPaid)}</span></div>
          <div className="kv"><span>Interest saved (plan)</span><span className="good">{eur(c.interestSaved)}</span></div>
          <div className="kv"><span>Time saved (plan)</span><span className="good">{c.monthsSaved != null ? duration(c.monthsSaved) : '—'}</span></div>
        </div>
      </div>

      {/* Four tiles */}
      <div className="grid cols-4">
        <Tile title="Principal" main={eur(c.principal.left)} mainLabel="left"
          bar={c.principal.paid / c.principal.original} rows={[['Original', eur(c.principal.original)], ['Paid', eur(c.principal.paid)], ['Left', eur(c.principal.left)]]} />
        <Tile title="Interest" main={eur(c.interest.left)} mainLabel="still to pay"
          bar={c.interest.paid / ((c.interest.paid + c.interest.left) || 1)} rows={[['Without extras', eur(c.interest.original)], ['Paid', eur(c.interest.paid)], ['Left on plan', eur(c.interest.left)]]} />
        <Tile title="Time" main={duration(c.time.left)} mainLabel="to go"
          bar={c.time.paid / (c.time.total || 1)} rows={[['Months paid', c.time.paid], ['Months left', c.time.left], ['Ends', mon(c.time.ends)]]} />
        <Tile title="Rate" main={pct(c.rate.now, 2)} mainLabel={c.rate.type === 'fixed' ? 'fixed' : 'variable'}
          rows={[['Fixed until', c.rate.fixedUntil ? mon(c.rate.fixedUntil) : '—'], ['Then', c.rate.after != null ? pct(c.rate.after, 2) : '—'], ['Incl. Law 128/75', pct(view.loan.levy || 0, 2)]]} />
      </div>

      {/* Target panel + chart */}
      <div className="grid cols-3">
        <div className="panel">
          <div className="panel-head"><div className="panel-title">Fixed-rate end and the switch</div></div>
          {!view.fixedEnd ? <div className="kv"><span>Rate type</span><span>Variable, no switch date</span></div>
            : c.payoff && c.payoff <= view.fixedEnd ? (
              <div className="kv"><span>On this plan</span><span className="good">Paid off before the rate switch ({mon(view.fixedEnd)})</span></div>
            ) : <>
              <div className="kv"><span>Balance left at {mon(view.fixedEnd)}</span><span>{c.balanceAtFixedEnd != null ? eur(c.balanceAtFixedEnd) : '—'}</span></div>
              <div className="kv"><span>Instalment before the switch</span><span>{c.rateChange ? eur2(c.rateChange.before) : '—'}</span></div>
              <div className="kv"><span>Instalment after the switch</span><span className={c.rateChange && c.rateChange.after > c.rateChange.before ? 'warn' : ''}>{c.rateChange ? eur2(c.rateChange.after) : '—'}</span></div>
            </>}
          <div className="kv"><span>Budget needed for target</span><span>{c.neededBudget != null ? eur(c.neededBudget) + '/mo' : '—'}</span></div>
          {n && (
            <>
              <div className="panel-title" style={{ marginTop: 14 }}>{mon(n.month)} instalment split</div>
              <SplitBar interest={n.interest} principal={n.principal} />
            </>
          )}
          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn primary" onClick={() => setShowSchedule(true)}>Schedule</button>
            <button className="btn" onClick={onEdit}>Edit loan</button>
          </div>
        </div>
        <div className="panel span-2">
          <div className="panel-head"><div className="panel-title">Balance · plan, paid and without extras</div></div>
          <LineChart labels={series.labels} series={chart.series} markers={chart.markers} height={280} />
        </div>
      </div>

      {showSchedule && <Schedule view={view} data={data} onClose={() => setShowSchedule(false)}
        onPay={(kind, row, existing) => openPay(kind, row, existing)}
        onPlanExtra={(month, amount) => setExtra({ month, amount: String(amount || '') })} />}

      {pay && <PaymentForm kind={pay.kind} month={pay.month} planned={pay.planned} existing={pay.existing}
        onClose={() => setPay(null)}
        onSave={async (p) => { if (await onSavePayment({ loanId: view.id, ...p })) setPay(null); }}
        onDelete={async () => { if (await onDeletePayment({ loanId: view.id, month: pay.month, kind: pay.kind })) setPay(null); }} />}

      {extra && (
        <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && setExtra(null)}>
          <div className="modal" style={{ width: 'min(420px, 100%)' }}>
            <h2>One-off extra payment · {mon(extra.month)}</h2>
            <p>Plan an extra payment for this month, on top of anything from your budget. Leave empty or 0 to remove it.</p>
            <label className="field">Amount (€)<input type="number" step="10" value={extra.amount} onChange={(e) => setExtra({ ...extra, amount: e.target.value })} /></label>
            <div className="modal-actions"><span />
              <div className="row">
                <button className="btn" onClick={() => setExtra(null)}>Cancel</button>
                <button className="btn primary" onClick={async () => { if (await onSavePlannedLump({ loanId: view.id, month: extra.month, amount: Math.max(0, parseFloat(extra.amount) || 0) })) setExtra(null); }}>Save</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Tile({ title, main, mainLabel, rows, bar }) {
  return (
    <div className="panel">
      <div className="panel-title">{title}</div>
      <div className="big" style={{ fontSize: 24 }}>{main} <span className="sub" style={{ fontSize: 12, fontWeight: 500 }}>{mainLabel}</span></div>
      {bar != null && <div className="progress"><i style={{ width: Math.max(0, Math.min(100, bar * 100)) + '%' }} /></div>}
      <div style={{ marginTop: 8 }}>{rows.map(([k, v]) => <div className="kv" key={k}><span>{k}</span><span>{v}</span></div>)}</div>
    </div>
  );
}

function SplitBar({ interest, principal }) {
  const total = interest + principal || 1;
  const ip = (interest / total) * 100;
  return (
    <div>
      <div className="split-bar"><i className="int" style={{ width: ip + '%' }} /><i className="prin" style={{ width: 100 - ip + '%' }} /></div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 4, fontSize: 12 }}>
        <span className="warn">Interest {eur2(interest)} ({Math.round(ip)}%)</span>
        <span className="good">Principal {eur2(principal)}</span>
      </div>
    </div>
  );
}
