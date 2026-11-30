export const currencies = { usd: 'دلار آمریکا', eur: 'یورو', gbp: 'پوند', aed: 'درهم', 'tmn-nobitex': 'تومان · نوبیتکس', 'tmn-wallex': 'تومان · والکس' };
const number = new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 8 });
const compact = new Intl.NumberFormat('fa-IR', { notation: 'compact', maximumFractionDigits: 2 });

export function numberText(value) {
  return Number.isFinite(value) ? number.format(value) : '—';
}

export function money(value, currency, abbreviated = false) {
  if (!Number.isFinite(value)) return '—';
  if (currency.startsWith('tmn')) return (abbreviated ? compact.format(value) : number.format(value)) + ' تومان';
  if (abbreviated) return compact.format(value) + ' ' + currency.toUpperCase();
  const digits = Math.abs(value) >= 1 ? 2 : Math.abs(value) >= 0.01 ? 4 : 8;
  return new Intl.NumberFormat('fa-IR', {
    style: 'currency', currency: currency.toUpperCase(), currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits,
  }).format(value);
}

export function percent(value) {
  return Number.isFinite(value)
    ? new Intl.NumberFormat('fa-IR', { style: 'percent', maximumFractionDigits: 2, signDisplay: 'exceptZero' }).format(value / 100)
    : '—';
}

export function clockText(value) {
  return value ? new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' }).format(value) : '—';
}

export function rawNumber(value) {
  return value.trim().replace(/[۰-۹٠-٩]/g, digit =>
    String(digit.charCodeAt(0) - (digit >= '۰' ? 1776 : 1632))).replace(/٫/g, '.').replace(/٬/g, '');
}

export function readLocal(key, fallback) {
  try { return JSON.parse(localStorage.getItem('crypto-market:' + key)) ?? fallback; }
  catch { return fallback; }
}

export function writeLocal(key, value) {
  try { localStorage.setItem('crypto-market:' + key, JSON.stringify(value)); }
  catch { /* app still works while storage is unavailable */ }
}

export function chartPoints(values, width, height) {
  if (values.length < 2) return '';
  const low = Math.min(...values);
  const high = Math.max(...values);
  return values.map((value, index) => {
    const x = index * width / (values.length - 1);
    const y = high === low ? height / 2 : 4 + (high - value) * (height - 8) / (high - low);
    return x.toFixed(2) + ',' + y.toFixed(2);
  }).join(' ');
}
