// Small gradient area line with an optional "you are here" dot. values: numbers; here: index or -1.
export default function Sparkline({ values, here = -1, color = '#a78bfa', height = 64 }) {
  const pts = values.filter((v) => v != null);
  if (pts.length < 2) return null;
  const w = 300, h = 60, max = Math.max(...pts) || 1;
  const x = (i) => (i / (values.length - 1)) * w;
  const y = (v) => 4 + (1 - v / max) * (h - 8);
  const line = values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v || 0).toFixed(1)).join(' ');
  const id = 'spark' + color.replace('#', '');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={height} preserveAspectRatio="none" style={{ display: 'block', marginTop: 10 }}>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".5" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + ` L${w},${h} L0,${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      {here >= 0 && <circle cx={x(here)} cy={y(values[here] || 0)} r="4" fill="#fff" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}
