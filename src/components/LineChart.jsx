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
      ctx.fillStyle = '#7d8da1';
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
          backgroundColor: s.fill ? s.color + '22' : s.color,
          borderDash: s.dashed ? [5, 4] : undefined,
          borderWidth: s.width || 2,
          pointRadius: 0,
          tension: 0.25,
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
          legend: { labels: { color: '#b6c2d0', boxWidth: 10, boxHeight: 10, font: { size: 11 } } },
          tooltip: { callbacks: { title: (items) => mon(items[0].label), label: (i) => i.dataset.label + ': ' + eur(i.parsed.y) } },
        },
        scales: {
          x: { ticks: { color: '#7d8da1', maxTicksLimit: 9, font: { size: 10 }, callback(v) { return mon(this.getLabelForValue(v)); } }, grid: { color: 'rgba(255,255,255,.04)' } },
          y: { ticks: { color: '#7d8da1', font: { size: 10 }, callback: (v) => '€' + Math.round(v / 1000) + 'k' }, grid: { color: 'rgba(255,255,255,.06)' }, beginAtZero: true },
        },
      },
    });
    return () => chart.destroy();
  }, [labels, series, markers]);
  return <div className="chart-box" style={{ height }}><canvas ref={canvas} /></div>;
}
