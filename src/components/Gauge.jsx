// Half-ring gauge for the on-track score. 100% fills the ring; above 100 the ring stays full and turns green.
export default function Gauge({ score, size = 170 }) {
  const has = score != null && isFinite(score);
  const s = has ? Math.max(0, score) : 0;
  const frac = Math.min(s, 100) / 100;
  const r = 40, cx = 50, cy = 52;
  const end = Math.PI * (1 - frac);
  const x = cx + r * Math.cos(end), y = cy - r * Math.sin(end);
  const arc = frac > 0 ? `M${cx - r},${cy} A${r},${r} 0 0 1 ${x.toFixed(2)},${y.toFixed(2)}` : null;
  const tone = !has ? 'muted' : s >= 100 ? 'ahead' : s >= 70 ? 'close' : 'behind';
  const stops = { ahead: ['#34d399', '#00d4ff'], close: ['#00d4ff', '#a78bfa'], behind: ['#fbbf24', '#fb7185'], muted: ['#555', '#555'] }[tone];
  return (
    <svg viewBox="0 0 100 62" width={size} height={size * 0.62} role="img" aria-label={has ? 'On-track score ' + Math.round(s) + '%' : 'No target'}>
      <defs>
        <linearGradient id={'gauge-' + tone} x1="0" x2="1">
          <stop offset="0" stopColor={stops[0]} />
          <stop offset="1" stopColor={stops[1]} />
        </linearGradient>
      </defs>
      <path d={`M${cx - r},${cy} A${r},${r} 0 0 1 ${cx + r},${cy}`} fill="none" stroke="rgba(255,255,255,.1)" strokeWidth="9" strokeLinecap="round" />
      {arc && <path d={arc} fill="none" stroke={`url(#gauge-${tone})`} strokeWidth="9" strokeLinecap="round" />}
      <text x={cx} y={cy - 4} textAnchor="middle" fill="#fff" fontSize="17" fontWeight="700" style={{ fontVariantNumeric: 'tabular-nums' }}>{has ? Math.round(s) + '%' : '—'}</text>
    </svg>
  );
}
