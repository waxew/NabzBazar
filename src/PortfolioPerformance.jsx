import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { marketChart } from './Components/services/getDataApi';
import { exchangeLabels, fetchExchangeChart } from './iranMarket';
import { currencies, money, percent, numberText } from './market';
import { dayMs, portfolioHistory } from './portfolioHistory';

const windows = [7, 30, 90];
const dates = new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' });
const currencyName = code => code === 'tmn' ? 'تومان' : currencies[code];

export default function PortfolioPerformance({ ledger, exchange, tomanQuotes }) {
  const units = [...new Set(Object.values(ledger).map(entry => entry.currency))].sort();
  const [preferredUnit, setUnit] = useState('usd');
  const unit = units.includes(preferredUnit) ? preferredUnit : units[0];
  const [days, setDays] = useState(30);
  const [metric, setMetric] = useState('value');
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState(null);
  const entries = useMemo(() => Object.entries(ledger).filter(([, entry]) => entry.currency === unit), [ledger, unit]);
  const isToman = unit === 'tmn';
  const source = isToman ? exchange : unit;
  const instruments = JSON.stringify(entries.map(([id]) => [id, isToman ? (tomanQuotes[id]?.exchangePair ?? null) : null]));
  const key = JSON.stringify([source, days, retry, instruments]);

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const quotes = {};
    const requests = JSON.parse(instruments);
    const now = Date.now();
    async function run() {
      for (let start = 0; start < requests.length && !controller.signal.aborted; start += 3) {
        await Promise.all(requests.slice(start, start + 3).map(async ([id, pair]) => {
          try {
            if ((isToman && !pair) || (!isToman && id.startsWith('exchange:'))) return;
            const data = isToman
              ? await fetchExchangeChart({ source, exchangePair: pair }, source, days, controller.signal)
              : await marketChart(id, source, days, controller.signal);
            const offset = isToman ? (days === 90 ? dayMs : 3600000) : 0;
            quotes[id] = (data.prices ?? []).map(([time, price]) => [time + offset, price]);
          } catch { /* Missing prices are represented as gaps in the valuation. */ }
        }));
      }
      if (!controller.signal.aborted) setLoaded({ key, now, quotes });
    }
    run();
    return () => controller.abort();
  }, [days, instruments, isToman, key, source]);

  const points = useMemo(() => loaded?.key === key
    ? portfolioHistory(entries, loaded.quotes, days, loaded.now) : [], [entries, loaded, key, days]);
  if (!units.length) return null;
  const busy = loaded?.key !== key;
  const latest = points[points.length - 1];
  const hasValues = points.some(point => point[metric] != null);
  const missing = points.some(point => point.missing);
  const label = metric === 'value' ? 'ارزش سبد' : 'درصد سود و زیان';
  const format = value => metric === 'value' ? money(value, unit) : percent(value);

  return <section className="performance-card" aria-labelledby="performance-title">
    <div className="section-heading">
      <div><h3 id="performance-title">عملکرد سبد</h3><span>{isToman ? exchangeLabels[exchange] : 'CoinGecko'}</span></div>
      <label className="select"><span className="sr-only">واحد حسابداری نمودار</span>
        <select value={unit} onChange={event => setUnit(event.target.value)}>
          {units.map(code => <option key={code} value={code}>{currencyName(code)}</option>)}
        </select>
      </label>
    </div>
    <div className="ranges performance-metrics" aria-label="معیار نمودار">
      <button type="button" aria-pressed={metric === 'value'} onClick={() => setMetric('value')}>ارزش سبد</button>
      <button type="button" aria-pressed={metric === 'roi'} onClick={() => setMetric('roi')}>درصد سود و زیان</button>
    </div>
    <div className="ranges performance-windows" aria-label="بازهٔ عملکرد">
      {windows.map(range => <button key={range} type="button" aria-pressed={days === range} onClick={() => setDays(range)}>{numberText(range)} روز</button>)}
    </div>
    {busy ? <p className="form-hint" role="status">در حال دریافت قیمت‌های تاریخی…</p> : <>
      {hasValues ? <div className="full-chart" dir="ltr" role="img" aria-label={label}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 12, right: 4, left: 4, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="#28342f" strokeDasharray="3 5" />
            <XAxis dataKey="time" minTickGap={32} tickFormatter={time => dates.format(time)} tick={{ fontSize: 10, fill: '#a5b2ad' }} />
            <YAxis width={70} tickFormatter={value => metric === 'value' ? money(value, unit, true) : percent(value)} tick={{ fontSize: 9, fill: '#a5b2ad' }} />
            <Tooltip labelFormatter={time => Number.isFinite(time) ? dates.format(time) : ''} formatter={value => [format(value), label]}
              contentStyle={{ background: '#1a2420', border: '1px solid #344338', borderRadius: 10 }} />
            <Area dataKey={metric} type="linear" stroke="#8bdfb3" fill="#8bdfb3" fillOpacity={0.2} dot={points.filter(point => point[metric] != null).length < 2} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div> : <p className="form-hint" role="status">{missing ? 'قیمت تاریخی کافی برای محاسبه موجود نیست.' : 'برای این بازه یا معیار دادهٔ کافی نداریم.'}</p>}
      {latest?.[metric] != null && <p className="period-change">آخرین محاسبه <bdi>{format(latest[metric])}</bdi></p>}
      {metric === 'roi' && <p className="form-hint">درصد سود و زیان از آغاز ثبت معاملات، نسبت به کل هزینهٔ خرید، با احتساب کارمزد و فروش.</p>}
      {missing && <><p className="form-hint">روزهای بدون قیمت کافی در نمودار خالی‌اند.</p>
        <button className="text-button" onClick={() => setRetry(value => value + 1)}>دریافت دوبارهٔ تاریخچه</button></>}
    </>}
  </section>;
}
