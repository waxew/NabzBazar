import { exchangeLabels } from './iranMarket';
import { money, numberText } from './market';

const localDate = new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const localClock = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit' });

function timeLabel(value) {
  const at = new Date(value ?? NaN);
  if (!Number.isFinite(at.valueOf())) return '';
  return at.toDateString() === new Date().toDateString() ? localClock.format(at) : localDate.format(at);
}

export function DualQuote({ id, compare, amount }) {
  const sides = [['usd', 'CoinGecko', compare.usd[id]], [compare.exchange, exchangeLabels[compare.exchange], compare.toman[id]]];
  return <div className="dual-quote" aria-label={amount == null ? 'قیمت دلاری و تومانی' : 'ارزش دلاری و تومانی'}>
    {sides.map(([code, source, quote]) => {
      const value = Number.isFinite(quote?.current_price) ? quote.current_price * (amount ?? 1) : null;
      const time = timeLabel(quote?.last_updated);
      return <div className="dual-side" key={code}>
        <strong><bdi>{value == null ? (code === 'usd' ? 'دلار —' : 'تومان —') : money(value, code)}</bdi></strong>
        <small>{source}{time ? ' · ' + (code === 'usd' ? 'قیمت ' : 'بررسی ') + time : ' · قیمت در دسترس نیست'}</small>
      </div>;
    })}
  </div>;
}

export function portfolioTotal(owned, holdings, quotes) {
  let value = 0;
  let known = 0;
  for (const item of owned) {
    const price = quotes[item.id]?.current_price;
    if (Number.isFinite(price)) { value += price * holdings[item.id].amount; known += 1; }
  }
  return { value: known || !owned.length ? value : null, known };
}

export function PortfolioTotals({ owned, holdings, compare }) {
  return <div className="dual-quote totals-pair" aria-label="جمع ارزش دلاری و تومانی">
    {[['usd', 'CoinGecko', compare.usd], [compare.exchange, exchangeLabels[compare.exchange], compare.toman]].map(([code, source, quotes]) => {
      const total = portfolioTotal(owned, holdings, quotes);
      return <div className="dual-side" key={code}>
        <small>{source}</small>
        <strong><bdi>{money(total.value, code)}</bdi></strong>
        {total.known < owned.length && <small>{numberText(total.known)} از {numberText(owned.length)} دارایی قیمت دارد</small>}
      </div>;
    })}
  </div>;
}
