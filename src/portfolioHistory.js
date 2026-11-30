import Decimal from 'decimal.js';

export const dayMs = 86400000;

export function portfolioHistory(entries, prices, days, now = Date.now()) {
  const assets = entries.map(([id, entry]) => ({
    trades: [...entry.trades].sort((a, b) => a.at - b.at || a.sequence - b.sequence),
    prices: (prices[id] ?? []).filter(([at, price]) => Number.isFinite(at) && Number.isFinite(price) && price > 0)
      .sort(([a], [b]) => a - b),
    tradesRead: 0,
    pricesRead: 0,
    amount: new Decimal(0),
  }));
  const firstTrade = Math.min(...assets.map(asset => asset.trades[0]?.at ?? Infinity));
  const midnight = Math.floor(now / dayMs) * dayMs;
  const dates = Array.from({ length: days }, (_, index) => midnight - (days - 1 - index) * dayMs);
  if (now > midnight) dates.push(now);

  let invested = new Decimal(0);
  let proceeds = new Decimal(0);
  let unknownCost = false;
  return dates.filter(time => time >= firstTrade).map(time => {
    let value = new Decimal(0);
    let missing = 0;
    for (const asset of assets) {
      while (asset.trades[asset.tradesRead]?.at <= time) {
        const trade = asset.trades[asset.tradesRead++];
        const quantity = new Decimal(trade.quantity);
        if (trade.side === 'buy') {
          asset.amount = asset.amount.plus(quantity);
          if (trade.price == null) unknownCost = true;
          else invested = invested.plus(quantity.times(trade.price)).plus(trade.fee);
        } else {
          asset.amount = asset.amount.minus(quantity);
          proceeds = proceeds.plus(quantity.times(trade.price)).minus(trade.fee);
        }
      }
      while (asset.prices[asset.pricesRead]?.[0] <= time) asset.pricesRead++;
      if (!asset.amount.gt(0)) continue;
      const quote = asset.prices[asset.pricesRead - 1];
      if (!quote || time - quote[0] > 36 * 3600000) missing++;
      else value = value.plus(asset.amount.times(quote[1]));
    }
    const profit = value.plus(proceeds).minus(invested);
    return {
      time,
      value: missing ? null : value.toNumber(),
      profit: missing || unknownCost ? null : profit.toNumber(),
      roi: missing || unknownCost || !invested.gt(0) ? null : profit.div(invested).times(100).toNumber(),
      missing,
    };
  });
}
