import Decimal from 'decimal.js';

const zero = () => new Decimal(0);
const decimals = /^(?:\d+(?:\.\d{0,18})?|\.\d{1,18})$/;

export function tradeValue(text, allowZero = false) {
  if (!decimals.test(text)) return null;
  try {
    const value = new Decimal(text);
    if (!value.isFinite() || value.gt('1e18') || (allowZero ? value.lt(0) : value.lte(0))) return null;
    return value.toFixed();
  } catch { return null; }
}

export function summarizeLedger(entry) {
  const trades = [...(entry?.trades ?? [])].sort((a, b) => a.at - b.at || a.sequence - b.sequence);
  let amount = zero();
  let basis = zero();
  let realized = zero();
  let unknownSales = false;
  let sales = 0;
  let fees = zero();
  for (const trade of trades) {
    const quantity = new Decimal(trade.quantity);
    const fee = new Decimal(trade.fee);
    const gross = trade.price == null ? null : quantity.times(trade.price);
    fees = fees.plus(fee);
    if (trade.side === 'buy') {
      basis = basis != null && gross != null ? basis.plus(gross).plus(fee) : null;
      amount = amount.plus(quantity);
    } else {
      if (quantity.gt(amount) || gross == null || fee.gt(gross)) return { valid: false };
      sales += 1;
      if (basis != null) {
        const removed = quantity.eq(amount) ? basis : basis.times(quantity).div(amount);
        realized = realized.plus(gross).minus(fee).minus(removed);
        basis = basis.minus(removed);
      } else {
        unknownSales = true;
      }
      amount = amount.minus(quantity);
      if (amount.isZero()) basis = zero();
    }
  }
  return {
    valid: true, amount: amount.toNumber(), basis: basis?.toNumber() ?? null, fees: fees.toNumber(),
    realized: unknownSales ? null : realized.toNumber(), sales, trades,
  };
}

export function migrateLegacyHoldings(legacy) {
  return Object.fromEntries(Object.entries(legacy ?? {}).filter(([, holding]) => holding.coin && holding.amount > 0)
    .map(([id, holding]) => [id, {
      coin: holding.coin,
      currency: 'usd',
      trades: [{ id: 'opening-' + id, side: 'buy', quantity: String(holding.amount),
        price: holding.cost == null ? null : String(holding.cost), fee: '0', at: 0, sequence: 0 }],
    }]));
}

export function nextTradeId() {
  return window.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random().toString(36).slice(2);
}
