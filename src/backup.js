import Decimal from 'decimal.js';
import { summarizeLedger } from './ledger';

const key = /^[a-z0-9_:-]{1,100}$/;
const uuid = /^[a-zA-Z0-9-]{1,110}$/;
const currency = /^(usd|eur|gbp|aed|tmn)$/;
const alertCurrency = /^(usd|eur|gbp|aed|tmn-nobitex|tmn-wallex)$/;
const reserved = new Set(['__proto__', 'constructor', 'prototype']);
const safeKey = value => typeof value === 'string' && key.test(value) && !reserved.has(value);
const object = value => value != null && typeof value === 'object' && !Array.isArray(value);
const text = (value, limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
const at = (value, min) => Number.isSafeInteger(value) && value >= min && value <= 8640000000000000;
const bad = () => { throw new Error('ساختار فایل پشتیبان معتبر نیست.'); };

function decimal(value, zero = true) {
  if (typeof value !== 'string' || !/^(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || value.length > 75) bad();
  const number = new Decimal(value);
  if (!number.isFinite() || number.gt('1e18') || number.lt(0) || (!zero && number.isZero()) || number.decimalPlaces() > 32) bad();
  return number.toFixed();
}

function coin(value, id) {
  if (!object(value) || value.id !== id || !text(value.name, 180) || !text(value.symbol, 55)) bad();
  const image = typeof value.image === 'string' && value.image.length <= 1000 && value.image.startsWith('https://')
    ? value.image : undefined;
  return { id, name: value.name, symbol: value.symbol, image };
}

function keyed(value, limit, map) {
  if (!object(value) || Object.keys(value).length > limit) bad();
  return Object.fromEntries(Object.entries(value).map(([id, item]) => {
    if (!safeKey(id)) bad();
    return [id, map(item, id)];
  }));
}

function cleanTrade(item) {
  if (!object(item) || !text(item.id, 120) || !/^[A-Za-z0-9:_-]+$/.test(item.id)
    || !['buy', 'sell'].includes(item.side) || !at(item.at, 0)
    || !Number.isSafeInteger(item.sequence) || item.sequence < 0
    || (item.price == null && (item.side !== 'buy' || item.at !== 0))) bad();
  return { id: item.id, side: item.side, at: item.at, sequence: item.sequence,
    quantity: decimal(item.quantity, false), price: item.price == null ? null : decimal(item.price), fee: decimal(item.fee) };
}

export function parseBackup(raw) {
  let data;
  try { data = JSON.parse(raw); } catch { bad(); }
  if (!object(data) || data.app !== 'nabz-bazaar' || data.schema !== 1 || !at(data.exportedAt, 1)) bad();
  let count = 0;
  const watch = keyed(data.watch, 1000, coin);
  const ledger = keyed(data.ledger, 1000, (item, id) => {
    if (!object(item) || typeof item.currency !== 'string' || !currency.test(item.currency)
      || !Array.isArray(item.trades) || !item.trades.length) bad();
    count += item.trades.length;
    if (count > 4000) bad();
    const trades = item.trades.map(cleanTrade);
    if (new Set(trades.map(trade => trade.id)).size !== trades.length) bad();
    const entry = { coin: coin(item.coin, id), currency: item.currency, trades };
    if (!summarizeLedger(entry).valid) bad();
    return entry;
  });
  if (!object(data.alerts) || Object.keys(data.alerts).length > 30) bad();
  const alerts = Object.fromEntries(Object.entries(data.alerts).map(([id, item]) => {
    if (!uuid.test(id) || id.length > 70 || reserved.has(id) || !object(item) || item.id !== id || !safeKey(item.coinId)
      || !text(item.name, 100) || typeof item.currency !== 'string' || !alertCurrency.test(item.currency)
      || !['above', 'below'].includes(item.direction) || !at(item.createdAt, 1)) bad();
    const pattern = item.currency === 'tmn-nobitex' ? /^[A-Z0-9]{1,24}IRT$/
      : item.currency === 'tmn-wallex' ? /^[A-Z0-9]{1,24}TMN$/ : /^$/;
    if (typeof item.pair !== 'string' || !pattern.test(item.pair)) bad();
    const cleaned = { id, coinId: item.coinId, name: item.name, currency: item.currency, pair: item.pair,
      direction: item.direction, createdAt: item.createdAt, target: decimal(String(item.target), false) };
    if (item.triggeredAt != null) {
      if (!at(item.triggeredAt, 1) || !Number.isFinite(item.triggeredPrice) || item.triggeredPrice <= 0) bad();
      cleaned.triggeredAt = item.triggeredAt;
      cleaned.triggeredPrice = item.triggeredPrice;
    }
    return [id, cleaned];
  }));
  return { watch, ledger, alerts, count, exportedAt: data.exportedAt };
}

export function combineBackup(current, incoming) {
  const ledger = { ...current.ledger };
  for (const [id, entry] of Object.entries(incoming.ledger)) {
    if (!Object.prototype.hasOwnProperty.call(ledger, id)) { ledger[id] = entry; continue; }
    const existing = ledger[id];
    if (existing.currency !== entry.currency) {
      throw new Error('ارز ثبت معاملات ' + existing.coin.name + ' در فایل پشتیبان با دفتر فعلی فرق دارد.');
    }
    const known = new Set(existing.trades.map(trade => trade.id));
    const trades = [...existing.trades, ...entry.trades.filter(trade => !known.has(trade.id))];
    const merged = { ...existing, trades };
    if (!summarizeLedger(merged).valid) {
      throw new Error('ترکیب معاملات ' + existing.coin.name + ' باعث فروش بیشتر از موجودی می‌شود.');
    }
    ledger[id] = merged;
  }
  return { ledger, watch: { ...incoming.watch, ...current.watch } };
}

export function exportBackup(data, alerts) {
  return JSON.stringify({ app: 'nabz-bazaar', schema: 1, exportedAt: Date.now(), ...data, alerts }, null, 2);
}
