import { useMemo, useState } from 'react';
import LineChart from './LineChart.jsx';
import Sparkline from './Sparkline.jsx';
import BudgetPanel from './BudgetPanel.jsx';
import { thisMonth, overdueAll, annualSchedule, todayKey, costPerEuro } from '../model.js';
import { eur, eur2, mon } from '../format.js';

export default function Dashboard({ views, data, onOpenLoan, onEditLoan, onAddLoan, onSaveBudget, onFillExtras }) {
  const tk = todayKey();
  const month = thisMonth(views, tk);
  const overdue = overdueAll(views, tk);
  const totalOut = views.reduce((s, v) => s + v.outstanding, 0);
  const totalSaved = views.reduce((s, v) => s + v.interestSaved, 0);
  const lastPayoff = views.reduce((m, v) => (v.payoffMonth && (!m || v.payoffMonth > m) ? v.payoffMonth : m), null);
  const [showYears, setShowYears] = useState(false);

  const chart = useMemo(() => {
    const months = new Set();
    views.forEach((v) => v.rows.forEach((r) => r.type === 'inst' && months.add(r.month)));
    const labels = [...months].sort();
    const series = views.map((v) => {
      const bal = {};
      v.rows.forEach((r) => { if (r.type === 'inst') bal[r.month] = r.bal; });
      return { label: v.label, color: v.color, fill: true, data: labels.map((m) => (bal[m] != null ? bal[m] : null)) };
    });
    const markers = views.filter((v) => v.fixedEnd).map((v) => ({ month: v.fixedEnd, color: v.color, label: v.label + ' fixed ends' }));
    const total = labels.map((_, i) => series.reduce((s, x) => s + (x.data[i] || 0), 0));
    const here = labels.findIndex((m) => m >= tk);
    return { labels, series, markers, total, here };
  }, [views, tk]);

  if (!views.length) {
    return (
      <div className="panel empty">
        <p>No loans yet.</p>
        <button className="btn primary" onClick={onAddLoan}>Add your first loan</button>
      </div>
    );
  }

  return (
    <div className="grid">
      <div className="grid cols-4">
        <div className="panel hero span-2">
          <div className="panel-title">Total outstanding</div>
          <div className="big">{eur(totalOut)}</div>
          <div className="row" style={{ marginTop: 8 }}>
            <span className="pill good">▼ {eur(totalSaved)} interest saved by extras</span>
            <span className="pill">Debt-free {mon(lastPayoff)}</span>
          </div>
          <Sparkline values={chart.total} here={chart.here} />
        </div>
        <div className="panel">
          <div className="panel-title">This month · {mon(tk)}</div>
          <div className={'big ' + (month.due > 0 ? '' : 'good')}>{!month.parts.length ? 'Nothing due' : month.due > 0 ? eur2(month.due) : 'All paid'}</div>
          <div className="sub">
            {month.due > 0 && <div>due</div>}
            {month.parts.map((p, i) => (
              <div key={i}><span className="dot" style={{ background: p.color }} /> {p.label} {p.due > 0 ? eur2(p.due) + ' due' : 'paid'}</div>
            ))}
            {month.paid > 0 && <div className="good">{eur2(month.paid)} already paid</div>}
          </div>
        </div>
        <div className="panel">
          <div className="panel-title">Overdue</div>
          {overdue.length ? (
            <>
              <div className="big bad">{overdue.reduce((s, o) => s + o.count, 0)} unpaid</div>
              <div className="sub">{overdue.map((o, i) => <div key={i}>{o.label}: {mon(o.months[0])}{o.count > 1 && ' to ' + mon(o.months[o.count - 1])}</div>)}</div>
            </>
          ) : (
            <>
              <div className="big good">None</div>
              <div className="sub">Every ended month is marked paid</div>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">Loans</div>
          <button className="btn" onClick={onAddLoan}>+ Add loan</button>
        </div>
        <div className="tbl-wrap">
          <table>
            <thead>
              <tr><th>Loan</th><th className="num">Outstanding</th><th>Next payment</th><th>Debt-free</th><th>Without extras</th><th className="num">Interest saved</th><th /></tr>
            </thead>
            <tbody>
              {views.map((v) => (
                <tr key={v.id} className="click" onClick={() => onOpenLoan(v.id)} title={'Open ' + v.label}>
                  <td><span className="dot" style={{ background: v.color }} /> {v.label}</td>
                  <td className="num">{eur(v.outstanding)}</td>
                  <td>{v.next ? mon(v.next.month) + ' · ' + eur2(v.next.inst + v.next.lump) : 'Fully paid'}</td>
                  <td>{mon(v.payoffMonth)}</td>
                  <td className="muted">{mon(v.basePayoff)}</td>
                  <td className="num good">{eur(v.interestSaved)}</td>
                  <td className="num"><button className="link" onClick={(e) => { e.stopPropagation(); onEditLoan(v.id); }}>Edit</button></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr><td>Total</td><td className="num">{eur(totalOut)}</td><td /><td /><td /><td className="num good">{eur(totalSaved)}</td><td /></tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="grid cols-2">
        <BudgetPanel views={views} data={data} onSave={onSaveBudget} onFillExtras={onFillExtras} />
        <div className="panel">
          <div className="panel-head"><div className="panel-title">Balance over time</div></div>
          <LineChart labels={chart.labels} series={chart.series} markers={chart.markers} height={260} />
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div className="panel-title">Yearly schedule · all loans</div>
          <button className="btn" onClick={() => setShowYears(!showYears)}>{showYears ? 'Hide' : 'Show'}</button>
        </div>
        {showYears && <YearTable views={views} />}
      </div>
    </div>
  );
}

function YearTable({ views }) {
  const years = annualSchedule(views);
  const t = years.reduce((a, y) => ({ inst: a.inst + y.inst, interest: a.interest + y.interest, principal: a.principal + y.principal, lumps: a.lumps + y.lumps }), { inst: 0, interest: 0, principal: 0, lumps: 0 });
  return (
    <div className="tbl-wrap">
      <table>
        <thead><tr><th>Year</th><th className="num">Instalments</th><th className="num">Interest</th><th className="num">Principal</th><th className="num">Extras and pay-offs</th><th className="num">Total paid</th><th className="num">Balance at year end</th></tr></thead>
        <tbody>
          {years.map((y) => (
            <tr key={y.year}>
              <td>{y.year}</td><td className="num">{eur2(y.inst)}</td><td className="num muted">{eur2(y.interest)}</td><td className="num">{eur2(y.principal)}</td>
              <td className="num accent">{eur2(y.lumps)}</td><td className="num">{eur2(y.inst + y.lumps)}</td><td className="num">{eur2(y.balance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr><td>Total</td><td className="num">{eur2(t.inst)}</td><td className="num">{eur2(t.interest)}</td><td className="num">{eur2(t.principal)}</td><td className="num">{eur2(t.lumps)}</td><td className="num">{eur2(t.inst + t.lumps)}</td><td className="num"><PerEuro c={costPerEuro(views)} /></td></tr></tfoot>
      </table>
    </div>
  );
}

// Total paid back for every €1 borrowed, on the plan and without extras.
export function PerEuro({ c }) {
  if (!c) return null;
  const f = (n) => '€' + n.toFixed(2);
  return (
    <span title="Everything paid back (instalments, extras, pay-offs) for every euro owed at the start. Past payments as recorded, future ones as planned.">
      {f(c.plan)} per €1 borrowed<br /><span className="muted" style={{ fontWeight: 400 }}>{f(c.withoutExtras)} without extras</span>
    </span>
  );
}
