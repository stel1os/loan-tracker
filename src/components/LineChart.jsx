import { useEffect, useRef } from 'react';
import { Chart, LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler } from 'chart.js';
import { mon, eur } from '../format.js';

Chart.register(LineController, LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler);

// Vertical dashed lines with a two-line label, e.g. fixed-rate end or target date.
const markersPlugin = {
  id: 'markers',
  afterDatasetsDraw(chart, _args, opts) {
    const list = (opts && opts.list) || [];
    const { ctx, chartArea, scales } = chart;
    list.forEach((m, i) => {
      const idx = chart.data.labels.indexOf(m.month);
      if (idx < 0) return;
      const x = scales.x.getPixelForValue(idx);
      ctx.save();
      ctx.strokeStyle = m.color;
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, chartArea.top);
      ctx.lineTo(x, chartArea.bottom);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = m.color;
      ctx.font = '11px system-ui, sans-serif';
      const right = x > chartArea.right - 90;
      ctx.textAlign = right ? 'right' : 'left';
      const tx = right ? x - 5 : x + 5;
      const ty = chartArea.top + 12 + (i % 2) * 28;
      ctx.fillText(m.label, tx, ty);
      ctx.fillStyle = '#9a9ecb';
      ctx.fillText(mon(m.month), tx, ty + 13);
      ctx.restore();
    });
  },
};

// labels: month keys. series: [{label, color, data, dashed?, fill?}]. markers: [{month, color, label}].
export default function LineChart({ labels, series, markers = [], height = 240 }) {
  const canvas = useRef(null);
  useEffect(() => {
    const chart = new Chart(canvas.current, {
      type: 'line',
      plugins: [markersPlugin],
      data: {
        labels,
        datasets: series.map((s) => ({
          label: s.label,
          data: s.data,
          borderColor: s.color,
          backgroundColor: s.fill ? (c) => {
            const area = c.chart.chartArea;
            if (!area) return s.color + '33';
            const g = c.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
            g.addColorStop(0, s.color + '66');
            g.addColorStop(1, s.color + '00');
            return g;
          } : s.color,
          borderDash: s.dashed ? [5, 4] : undefined,
          borderWidth: s.width || 2.5,
          pointRadius: 0,
          tension: 0.35,
          fill: !!s.fill,
          spanGaps: false,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          markers: { list: markers },
          legend: { labels: { color: '#c9cbef', usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, font: { size: 11 } } },
          tooltip: { backgroundColor: 'rgba(22,24,56,.95)', borderColor: 'rgba(255,255,255,.12)', borderWidth: 1, padding: 10, cornerRadius: 12, callbacks: { title: (items) => mon(items[0].label), label: (i) => i.dataset.label + ': ' + eur(i.parsed.y) } },
        },
        scales: {
          x: { ticks: { color: '#9a9ecb', maxTicksLimit: 9, font: { size: 10 }, callback(v) { return mon(this.getLabelForValue(v)); } }, grid: { display: false }, border: { display: false } },
          y: { ticks: { color: '#9a9ecb', font: { size: 10 }, callback: (v) => '€' + Math.round(v / 1000) + 'k' }, grid: { color: 'rgba(255,255,255,.06)' }, border: { display: false }, beginAtZero: true },
        },
      },
    });
    return () => chart.destroy();
  }, [labels, series, markers]);
  return <div className="chart-box" style={{ height }}><canvas ref={canvas} /></div>;
}
