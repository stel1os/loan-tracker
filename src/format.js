const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const eur0 = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2f = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num2 = new Intl.NumberFormat('el-GR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const eur = (n) => (n == null || isNaN(n) ? '—' : eur0.format(n));
export const eur2 = (n) => (n == null || isNaN(n) ? '—' : eur2f.format(n));
export const n2 = (n) => (n == null || isNaN(n) ? '—' : num2.format(n));
export const pct = (n, d = 0) => (n == null || isNaN(n) ? '—' : n.toFixed(d) + '%');
export const monthName = (i) => MONTHS[i - 1];
export function mon(key) {
  if (!key) return '—';
  return MONTHS[+key.slice(5, 7) - 1] + ' ' + key.slice(0, 4);
}
export function monthsBetween(a, b) {
  return (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
}
