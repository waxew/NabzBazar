import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Archive, ArrowDown, ArrowLeft, ArrowUp, Bell, ChevronDown, Clock3, Plus, RefreshCw, Search, Star, Wallet, X } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fetchData, marketChart, searchCoin } from './Components/services/getDataApi';
import { chartPoints, clockText, currencies, money, numberText, percent, readLocal, writeLocal } from './market';
import { accountingCurrency, exchangeLabels, fetchExchange, fetchExchangeChart, isLocalMarket } from './iranMarket';
import { summarizeLedger } from './ledger';
import { android, getAlerts } from './native';
import { AlertForm, AlertPage } from './Alerts';
import TradePanel from './TradePanel';
import BackupPage from './BackupPage';
import { combineBackup } from './backup';
import { loadPortfolio, restoreData } from './portfolioData';
import { DualQuote, PortfolioTotals } from './DualQuote';
import PortfolioPerformance from './PortfolioPerformance';

const tabs = { market: 'بازار', watch: 'پیگیری', portfolio: 'دارایی‌ها', alerts: 'هشدارها' };
const tabIcons = { market: Activity, watch: Star, portfolio: Wallet, alerts: Bell };
const ranges = { 1: '۲۴ ساعت', 7: '۷ روز', 30: '۳۰ روز', 90: '۹۰ روز' };
const sortOptions = { cap: 'ارزش بازار', rising: 'بیشترین رشد', falling: 'بیشترین افت', volume: 'حجم معاملات' };
const defaultAggregate = { coins: [], at: null };

function useLocal(key, fallback) {
  const [value, setValue] = useState(() => readLocal(key, fallback));
  useEffect(() => writeLocal(key, value), [key, value]);
  return [value, setValue];
}

function upDown(value) {
  return Number.isFinite(value) && value !== 0 ? (value > 0 ? 'positive' : 'negative') : '';
}

function CoinIcon({ coin, size = 36 }) {
  return <span className="coin-icon" style={{ '--coin-size': size + 'px' }}>
    <span aria-hidden="true">{coin.symbol?.slice(0, 2).toUpperCase()}</span>
    {coin.image && <img src={coin.image} alt="" width={size} height={size} loading="lazy" onError={event => { event.currentTarget.hidden = true; }} />}
  </span>;
}

function Spark({ values, value }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (!values || values.length < 2) return;
    const context = canvas.current.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, 144, 56);
    context.strokeStyle = value < 0 ? '#fa8590' : '#8bdfb3';
    context.lineWidth = 3;
    context.lineJoin = 'round';
    context.beginPath();
    chartPoints(values, 142, 56).split(' ').forEach((pair, i) => {
      const [x, y] = pair.split(',').map(Number);
      if (i) context.lineTo(x + 1, y);
      else context.moveTo(x + 1, y);
    });
    context.stroke();
  }, [values, value]);
  return values?.length > 1 ? <canvas ref={canvas} className="spark" width="144" height="56" aria-hidden="true" /> : null;
}

function Change({ value }) {
  return <bdi className={'change ' + upDown(value)}>{percent(value)}</bdi>;
}

function CoinList({ coins, currency, watch, holdings, open, toggle, compare, returns, portfolio = false }) {
  return <div className="coin-list">
    {coins.map(coin => {
      const holding = holdings[coin.id];
      const gain = returns?.[coin.id];
      return <div className="coin-card" key={coin.id}><div className="coin-row">
        <button className="coin-main" onClick={() => open(coin)}>
          <CoinIcon coin={coin} />
          <span className="coin-label">
            <strong dir="auto">{coin.name}</strong>
            <small><bdi>{coin.symbol?.toUpperCase()}</bdi>{portfolio && ' · ' + numberText(holding.amount)}</small>
          </span>
          <Spark values={coin.sparkline_in_7d?.price} value={coin.price_change_percentage_7d_in_currency} />
          <span className="quote">
            <strong><bdi>{money(portfolio && holding.amount === 0 ? 0 : portfolio && Number.isFinite(coin.current_price) ? coin.current_price * holding.amount : coin.current_price, currency)}</bdi></strong>
            {portfolio ? (gain ? <small className={upDown(gain.profit)} aria-label="درصد سود و زیان"><bdi>{percent(gain.percent)}</bdi></small>
              : <small>{holding.amount > 0 ? 'ارزش دارایی' : 'بدون موجودی'}</small>) : <Change value={coin.price_change_percentage_24h} />}
          </span>
        </button>
        <button className={'icon-button star-button ' + (watch[coin.id] ? 'is-starred' : '')}
          aria-label={'پیگیری ' + coin.name} aria-pressed={Boolean(watch[coin.id])} onClick={() => toggle(coin)}>
          <Star size={17} fill={watch[coin.id] ? 'currentColor' : 'none'} />
        </button>
      </div>
        {(!portfolio || holding.amount > 0) && <DualQuote id={coin.id} compare={compare} amount={portfolio ? holding.amount : undefined} />}
        {portfolio && holding.amount > 0 && <div className="asset-basis">
          <span>میانگین خرید <bdi>{holding.basis == null ? '—' : money(holding.basis / holding.amount, holding.currency)}</bdi></span>
          <span>سود و زیان <bdi className={gain ? upDown(gain.profit) : ''}>{gain ? money(gain.profit, holding.currency) : '—'}</bdi></span>
        </div>}
      </div>;
    })}
  </div>;
}

function Notice({ children, action, actionText = 'دوباره تلاش کنید' }) {
  return <div className="notice" role="status">
    <span>{children}</span>{action && <button className="text-button" onClick={action}>{actionText}</button>}
  </div>;
}

function DashboardCard({ coins, currency, open }) {
  const bitcoin = coins.find(coin => coin.id === 'bitcoin');
  const ranked = coins.filter(coin => Number.isFinite(coin.price_change_percentage_24h));
  return <section className="market-hero" aria-label="نمای بازار">
    <div className="hero-price">
      <span className="hero-label">بیت‌کوین <bdi>BTC</bdi></span>
      <strong><bdi>{money(bitcoin?.current_price, currency)}</bdi></strong>
      <div className="hero-meta"><Change value={bitcoin?.price_change_percentage_24h} /><span>۲۴ ساعت گذشته</span></div>
    </div>
    <Spark values={bitcoin?.sparkline_in_7d?.price} value={bitcoin?.price_change_percentage_7d_in_currency} />
    {bitcoin && <button className="hero-link" onClick={() => open(bitcoin)}>نمودار بیت‌کوین <ArrowLeft size={14} /></button>}
    {!!ranked.length && <div className="breadth">
      <span className="positive"><ArrowUp size={14} /> {numberText(ranked.filter(coin => coin.price_change_percentage_24h > 0).length)} صعودی</span>
      <span className="negative"><ArrowDown size={14} /> {numberText(ranked.filter(coin => coin.price_change_percentage_24h < 0).length)} نزولی</span>
      <small>در فهرست بازار</small>
    </div>}
  </section>;
}

function Detail({ coin, currency, starred, entry, onClose, onToggle, onSave, alertsChanged, compare, initialPanel }) {
  const dialog = useRef(null);
  const [days, setDays] = useState(7);
  const [retry, setRetry] = useState(0);
  const [series, setSeries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(initialPanel ?? null);
  const featureArea = useRef(null);
  const exchangePair = coin.exchangePair;
  const source = coin.source;

  useEffect(() => {
    const element = dialog.current;
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.closeCryptoPanel = () => { onClose(); return true; };
    return () => {
      document.body.style.overflow = previous;
      delete window.closeCryptoPanel;
    };
  }, [onClose]);

  useEffect(() => {
    if (initialPanel) featureArea.current?.scrollIntoView({ block: 'start' });
  }, [initialPanel]);

  useEffect(() => {
    const controller = new AbortController();
    setSeries([]);
    setLoading(true);
    setError('');
    const request = isLocalMarket(currency) ? fetchExchangeChart({ exchangePair, source }, currency, days, controller.signal)
      : coin.id.startsWith('exchange:') ? Promise.resolve({ prices: [] }) : marketChart(coin.id, currency, days, controller.signal);
    request
      .then(data => setSeries((data.prices ?? []).filter(([time, price]) => Number.isFinite(time) && Number.isFinite(price))
        .map(([time, price]) => ({ time, price }))))
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [coin.id, exchangePair, source, currency, days, retry]);

  const first = series[0]?.price;
  const last = series[series.length - 1]?.price;
  const performance = first > 0 ? (last / first - 1) * 100 : null;
  const stroke = performance < 0 ? '#fa8590' : '#8bdfb3';
  const date = new Intl.DateTimeFormat('fa-IR', days === 1 ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' });

  return <dialog ref={dialog} className="detail" aria-labelledby="coin-title"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialog.current) onClose(); }}>
    <div className="detail-inner">
      <div className="detail-head">
        <CoinIcon coin={coin} size={46} />
        <div><h2 id="coin-title" dir="auto">{coin.name}</h2><small><bdi>{coin.symbol?.toUpperCase()}</bdi></small></div>
        <div className="detail-actions">
          <button className={'icon-button ' + (starred ? 'is-starred' : '')} aria-label="پیگیری ارز" aria-pressed={starred} onClick={() => onToggle(coin)}><Star size={21} fill={starred ? 'currentColor' : 'none'} /></button>
          <button className="icon-button" aria-label="بستن نمودار" onClick={onClose}><X size={23} /></button>
        </div>
      </div>
      <div className="detail-price"><strong><bdi>{money(coin.current_price, currency)}</bdi></strong> <Change value={coin.price_change_percentage_24h} /> <small>{exchangeLabels[currency] ?? 'CoinGecko'} · ۲۴ ساعت</small></div>
      <DualQuote id={coin.id} compare={compare} />
      <div className="ranges" aria-label="بازهٔ نمودار">
        {Object.entries(ranges).map(([key, label]) => <button key={key} aria-pressed={Number(key) === days} onClick={() => setDays(Number(key))}>{label}</button>)}
      </div>
      <div className="full-chart" dir="ltr" aria-label="نمودار تاریخی قیمت">
        {loading ? <p className="chart-status" dir="rtl">در حال دریافت نمودار…</p> : error ? <Notice action={() => setRetry(value => value + 1)}>{error}</Notice>
          : series.length > 1 ? <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={series} margin={{ left: 0, right: 4, top: 12, bottom: 0 }}>
              <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={stroke} stopOpacity={0.32} /><stop offset="100%" stopColor={stroke} stopOpacity={0.02} /></linearGradient></defs>
              <CartesianGrid vertical={false} stroke="#28342f" strokeDasharray="3 5" />
              <XAxis dataKey="time" minTickGap={35} tickFormatter={value => date.format(value)} tick={{ fontSize: 10, fill: '#a5b2ad' }} axisLine={false} tickLine={false} />
              <YAxis orientation="right" scale="linear" domain={['dataMin', 'dataMax']} width={61} tickFormatter={value => money(value, currency, true)} tick={{ fontSize: 9, fill: '#a5b2ad' }} axisLine={false} tickLine={false} />
              <Tooltip labelFormatter={value => date.format(value)} formatter={value => [money(value, currency), 'قیمت']} contentStyle={{ background: '#1a2420', border: '1px solid #34433c', borderRadius: 10, color: '#fff' }} />
              <Area dataKey="price" type="linear" stroke={stroke} strokeWidth={2} fill="url(#chart-fill)" isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer> : <p className="chart-status" dir="rtl">دادهٔ کافی برای این بازه موجود نیست.</p>}
      </div>
      {!loading && !error && series.length > 1 && <div className="period-change">تغییر در این بازه <Change value={performance} /></div>}
      <dl className="stats">
        <div><dt>ارزش بازار</dt><dd><bdi>{money(coin.market_cap, currency, true)}</bdi></dd></div>
        <div><dt>حجم ۲۴ ساعته</dt><dd><bdi>{money(coin.total_volume, currency, true)}</bdi></dd></div>
        <div><dt>بیشترین قیمت ۲۴ ساعت</dt><dd><bdi>{money(coin.high_24h, currency)}</bdi></dd></div>
        <div><dt>کمترین قیمت ۲۴ ساعت</dt><dd><bdi>{money(coin.low_24h, currency)}</bdi></dd></div>
      </dl>
      <div className="feature-buttons" ref={featureArea}>
        <button className="primary-button" aria-expanded={panel === 'trade'} onClick={() => setPanel(panel === 'trade' ? null : 'trade')}><Wallet size={18} /> ثبت خرید و فروش</button>
        <button className="wide-button" aria-expanded={panel === 'alert'} onClick={() => setPanel(panel === 'alert' ? null : 'alert')}><Bell size={18} /> تنظیم هشدار</button>
      </div>
      {panel === 'trade' && <TradePanel coin={coin} marketCurrency={currency} entry={entry} update={onSave} />}
      {panel === 'alert' && <AlertForm coin={coin} currency={currency} changed={alertsChanged} />}
    </div>
  </dialog>;
}

export default function App() {
  const [preferred, setCurrency] = useLocal('currency', 'usd');
  const currency = preferred in currencies ? preferred : 'usd';
  const [portfolio, setPortfolio] = useState(loadPortfolio);
  const { watch, ledger } = portfolio;
  useEffect(() => writeLocal('portfolio-data', portfolio), [portfolio]);
  const holdings = useMemo(() => Object.fromEntries(Object.entries(ledger).map(([id, entry]) =>
    [id, { ...summarizeLedger(entry), coin: entry.coin, currency: entry.currency }])), [ledger]);
  const [cache, setCache] = useState(() => readLocal('quotes', {}));
  const [extra, setExtra] = useState(() => readLocal('extra', {}));
  const [tab, setTab] = useState(() => new URLSearchParams(window.location.search).has('alerts') ? 'alerts' : 'market');
  const [rules, setRules] = useState(getAlerts);
  const [permission, setPermission] = useState(() => Boolean(android()?.notificationsEnabled()));
  const [sort, setSort] = useState('cap');
  const [query, setQuery] = useState('');
  const [searchAll, setSearchAll] = useState(false);
  const [searchResult, setSearchResult] = useState({ key: '', coins: [], error: '', loading: false });
  const [refresh, setRefresh] = useState(0);
  const [status, setStatus] = useState({ currency: '', loading: true, error: '' });
  const [extraStatus, setExtraStatus] = useState('');
  const [selected, setSelected] = useState(null);
  const [initialPanel, setInitialPanel] = useState(null);
  const [visibleCount, setVisibleCount] = useState(20);

  const market = cache[currency] ?? defaultAggregate;
  const cachedExtra = extra[currency] ?? {};
  const localMarket = isLocalMarket(currency);
  const [preferredExchange, setPreferredExchange] = useLocal('compare-exchange', 'tmn-nobitex');
  const exchange = localMarket ? currency : isLocalMarket(preferredExchange) ? preferredExchange : 'tmn-nobitex';
  const sortMode = localMarket && sort === 'cap' ? 'volume' : sort;
  const localQuery = query.trim().toLowerCase();
  const close = useCallback(() => { setSelected(null); setInitialPanel(null); }, []);
  const reload = useCallback(() => setRefresh(value => value + 1), []);
  const readAlerts = useCallback(() => {
    setRules(getAlerts());
    setPermission(Boolean(android()?.notificationsEnabled()));
  }, []);
  const directQuotes = useMemo(() => Object.fromEntries(market.coins.map(coin => [coin.id, coin])), [market.coins]);
  const trackedIds = useMemo(() => [...new Set([...Object.keys(watch), ...Object.keys(holdings)])], [watch, holdings]);
  const trackedMissing = trackedIds.filter(id => !directQuotes[id]).sort().join(',');
  const trackedMeta = useMemo(() => ({ ...watch, ...Object.fromEntries(Object.entries(holdings).map(([id, holding]) => [id, holding.coin])) }), [holdings, watch]);

  const storeMarket = useCallback((code, coins) => {
    const at = Math.max(...coins.map(coin => Date.parse(coin.last_updated) || 0)) || null;
    setCache(previous => ({ ...previous, [code]: { coins, at } }));
  }, []);

  useEffect(() => writeLocal('quotes', cache), [cache]);

  useEffect(() => {
    const controller = new AbortController();
    setStatus({ currency, loading: true, error: '' });
    const request = localMarket ? fetchExchange(currency, controller.signal) : fetchData(currency, { signal: controller.signal });
    request.then(coins => {
      if (controller.signal.aborted) return;
      if (!Array.isArray(coins) || !coins.length) throw new Error('فهرست قیمت‌ها در دسترس نیست.');
      storeMarket(currency, coins);
      setStatus({ currency, loading: false, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) setStatus({ currency, loading: false, error: error.message });
    });
    return () => controller.abort();
  }, [currency, localMarket, refresh, storeMarket]);

  useEffect(() => {
    const controller = new AbortController();
    for (const code of ['usd', exchange]) {
      if (code === currency) continue;
      const request = code === 'usd' ? fetchData(code, { signal: controller.signal }) : fetchExchange(code, controller.signal);
      request.then(coins => {
        if (!controller.signal.aborted && Array.isArray(coins) && coins.length) storeMarket(code, coins);
      }).catch(() => { /* Keep the last prices when this source is unavailable. */ });
    }
    return () => controller.abort();
  }, [currency, exchange, refresh, storeMarket]);

  useEffect(() => {
    window.openPriceAlerts = () => { close(); setTab('alerts'); window.scrollTo(0, 0); readAlerts(); };
    window.updateNativeAlerts = readAlerts;
    document.addEventListener('visibilitychange', readAlerts);
    return () => {
      delete window.openPriceAlerts;
      delete window.updateNativeAlerts;
      document.removeEventListener('visibilitychange', readAlerts);
    };
  }, [close, readAlerts]);

  useEffect(() => {
    if (tab !== 'alerts') return;
    readAlerts();
    const timer = setInterval(readAlerts, 10000);
    return () => clearInterval(timer);
  }, [readAlerts, tab]);

  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden && !selected) reload(); }, 120000);
    return () => clearInterval(timer);
  }, [reload, selected]);

  useEffect(() => {
    setExtraStatus('');
    if (!trackedMissing || localMarket || currency === 'usd' || !['watch', 'portfolio'].includes(tab)) return;
    const controller = new AbortController();
    const remaining = trackedMissing.split(',').filter(id => !id.startsWith('exchange:'));
    if (!remaining.length) return;
    const groups = [];
    for (let index = 0; index < remaining.length; index += 80) groups.push(remaining.slice(index, index + 80));
    Promise.all(groups.map(ids => fetchData(currency, { ids, signal: controller.signal })))
      .then(results => {
        if (controller.signal.aborted) return;
        const coins = results.flat();
        setExtra(previous => ({
          ...previous,
          [currency]: { ...previous[currency], ...Object.fromEntries(coins.map(coin => [coin.id, coin])) },
        }));
        if (coins.length < remaining.length) setExtraStatus('قیمت بعضی دارایی‌ها در دسترس نیست.');
      })
      .catch(error => { if (!controller.signal.aborted) setExtraStatus(error.message); });
    return () => controller.abort();
  }, [currency, localMarket, refresh, tab, trackedMissing]);

  const matches = useMemo(() => market.coins.filter(coin => !localQuery ||
    [coin.name, coin.symbol, coin.id].some(value => value?.toLowerCase().includes(localQuery))), [market.coins, localQuery]);
  const globalSearch = !localMarket && tab === 'market' && localQuery.length >= 2 && (searchAll || (!matches.length && !status.loading));
  const searchKey = currency + ':' + localQuery;
  useEffect(() => {
    if (!globalSearch) return;
    const controller = new AbortController();
    setSearchResult({ key: searchKey, coins: [], error: '', loading: true });
    const timer = setTimeout(async () => {
      try {
        const data = await searchCoin(localQuery, controller.signal);
        const ids = (data.coins ?? []).slice(0, 16).map(coin => coin.id);
        const missing = ids.filter(id => !directQuotes[id]);
        const additional = missing.length ? await fetchData(currency, { ids: missing, signal: controller.signal }) : [];
        if (!controller.signal.aborted) {
          setSearchResult({ key: searchKey, coins: [...ids.map(id => directQuotes[id]).filter(Boolean), ...additional], error: '', loading: false });
        }
      } catch (error) {
        if (!controller.signal.aborted) setSearchResult({ key: searchKey, coins: [], error: error.message, loading: false });
      }
    }, 420);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [currency, directQuotes, globalSearch, localQuery, searchKey]);

  const activeSearch = globalSearch && searchResult.key === searchKey ? searchResult : null;
  const displayed = useMemo(() => {
    const merged = [...new Map([...matches, ...(activeSearch?.coins ?? [])].map(coin => [coin.id, coin])).values()];
    const field = sortMode === 'cap' ? 'market_cap' : sortMode === 'volume' ? 'total_volume' : 'price_change_percentage_24h';
    return merged.sort((a, b) => {
      const aValue = Number.isFinite(a[field]) ? a[field] : sortMode === 'falling' ? Infinity : -Infinity;
      const bValue = Number.isFinite(b[field]) ? b[field] : sortMode === 'falling' ? Infinity : -Infinity;
      return sortMode === 'falling' ? aValue - bValue : bValue - aValue;
    });
  }, [matches, activeSearch, sortMode]);

  const usdMarket = cache.usd?.coins ?? defaultAggregate.coins;
  const tomanMarket = cache[exchange]?.coins ?? defaultAggregate.coins;
  const usdMarketQuotes = useMemo(() => Object.fromEntries(usdMarket.map(coin => [coin.id, coin])), [usdMarket]);
  const tomanQuotes = useMemo(() => Object.fromEntries(tomanMarket.map(coin => [coin.id, coin])), [tomanMarket]);
  const comparisonIds = [...new Set([
    ...trackedIds,
    ...(tab === 'market' ? displayed.slice(0, visibleCount).map(coin => coin.id) : []),
    ...(selected ? [selected.id] : []),
  ])].filter(id => !id.startsWith('exchange:') && !usdMarketQuotes[id]).sort().join(',');

  useEffect(() => {
    if (!comparisonIds) return;
    const controller = new AbortController();
    const ids = comparisonIds.split(',');
    const chunks = [];
    for (let start = 0; start < ids.length; start += 80) chunks.push(ids.slice(start, start + 80));
    Promise.all(chunks.map(group => fetchData('usd', { ids: group, sparkline: false, signal: controller.signal })))
      .then(results => {
        if (controller.signal.aborted) return;
        const quotes = Object.fromEntries(results.flat().map(coin => [coin.id, coin]));
        setExtra(previous => ({ ...previous, usd: { ...previous.usd, ...quotes } }));
      }).catch(() => { /* The price tile indicates missing quotes. */ });
    return () => controller.abort();
  }, [comparisonIds, refresh]);

  useEffect(() => writeLocal('extra', extra), [extra]);

  const compare = {
    exchange,
    usd: { ...extra.usd, ...usdMarketQuotes, ...(currency === 'usd' ? Object.fromEntries((activeSearch?.coins ?? []).map(coin => [coin.id, coin])) : {}) },
    toman: tomanQuotes,
  };
  const trackedQuote = id => directQuotes[id] ?? cachedExtra[id] ?? trackedMeta[id];
  const portfolioCoins = Object.keys(holdings).map(trackedQuote).filter(Boolean);
  const watchCoins = Object.keys(watch).map(trackedQuote).filter(Boolean);
  const owned = portfolioCoins.filter(coin => holdings[coin.id].amount > 0);
  const unit = accountingCurrency(currency);
  const returns = {};
  for (const coin of owned) {
    const { amount, basis, currency: costUnit } = holdings[coin.id];
    const price = costUnit === 'usd' ? compare.usd[coin.id]?.current_price
      : costUnit === 'tmn' ? compare.toman[coin.id]?.current_price
      : costUnit === unit ? coin.current_price
      : (extra[costUnit]?.[coin.id] ?? cache[costUnit]?.coins.find(item => item.id === coin.id))?.current_price;
    if (basis == null || !Number.isFinite(price)) continue;
    const profit = price * amount - basis;
    returns[coin.id] = { profit, percent: basis > 0 ? profit / basis * 100 : null };
  }
  const withCost = owned.filter(coin => holdings[coin.id].currency === unit && returns[coin.id]);
  const profit = withCost.reduce((sum, coin) => sum + returns[coin.id].profit, 0);
  const realized = Object.values(holdings).filter(holding => holding.sales).reduce((totals, holding) => {
    const previous = totals[holding.currency] ?? { value: 0, unknown: false };
    totals[holding.currency] = { value: previous.value + (holding.realized ?? 0), unknown: previous.unknown || holding.realized == null };
    return totals;
  }, {});
  const loading = status.currency !== currency || status.loading;
  const stale = market.at && Date.now() - market.at > 10 * 60 * 1000;

  function metadata(coin) {
    const { id, name, symbol, image } = coin;
    return { id, name, symbol, image };
  }

  function toggleWatch(coin) {
    setPortfolio(previous => {
      const next = { ...previous.watch };
      if (next[coin.id]) delete next[coin.id];
      else next[coin.id] = metadata(coin);
      return { ...previous, watch: next };
    });
  }

  function saveTrades(id, entry) {
    setPortfolio(previous => {
      const next = { ...previous.ledger };
      if (entry) next[id] = entry;
      else delete next[id];
      return { ...previous, ledger: next };
    });
  }

  function switchTab(destination) {
    setTab(destination);
    window.scrollTo(0, 0);
  }

  function restoreBackup(incoming) {
    const next = combineBackup(portfolio, incoming);
    restoreData(next, incoming.alerts);
    setPortfolio(next);
    readAlerts();
  }

  const activeCoin = selected && (directQuotes[selected.id] ?? cachedExtra[selected.id] ?? selected);
  return <div className="app-shell">
    <header className="topbar">
      <div className="brand"><span className="brand-icon"><Activity size={24} /></span><h1>نبض بازار</h1></div>
      <div className="header-actions">
        <label className="select currency-select">
          <span className="sr-only">واحد پول</span>
          <select value={currency} onChange={event => {
            const value = event.target.value;
            if (isLocalMarket(value)) setPreferredExchange(value);
            setCurrency(value);
            setVisibleCount(20);
            setSearchAll(false);
          }}>
            {Object.entries(currencies).map(([key, label]) => <option value={key} key={key}>{isLocalMarket(key) ? label : key.toUpperCase() + ' · ' + label}</option>)}
          </select>
          <ChevronDown size={14} />
        </label>
        <button className="icon-button" disabled={loading} onClick={reload} aria-label="به‌روزرسانی قیمت‌ها"><RefreshCw size={19} className={loading ? 'rotating' : ''} /></button>
        <button className="icon-button" onClick={() => switchTab('backup')} aria-label="پشتیبان‌گیری"><Archive size={19} /></button>
      </div>
    </header>
    <main>
      {tab === 'market' && <>
        <DashboardCard coins={market.coins} currency={currency} open={setSelected} />
        <div className="market-status" role="status"><Clock3 size={14} />
          <span>{loading ? 'در حال به‌روزرسانی…' : market.at
            ? (stale || status.error ? 'آخرین قیمت ذخیره‌شده، ' : 'آخرین دادهٔ بازار، ') + clockText(market.at)
            : 'زمان به‌روزرسانی در دسترس نیست'}</span>
          {market.at && stale && <small>{new Intl.DateTimeFormat('fa-IR', { month: 'short', day: 'numeric' }).format(market.at)}</small>}
        </div>
        {status.error && !loading && <Notice action={reload}>{status.error}</Notice>}
        <section className="market-list" aria-labelledby="market-heading">
          <div className="section-heading"><div><h2 id="market-heading">رمزارزها</h2><span>{localQuery ? numberText(displayed.length) + ' نتیجه' : market.coins.length ? numberText(market.coins.length) + (localMarket ? ' بازار تومانی · ' + exchangeLabels[currency] : ' ارز برتر بازار') : 'قیمت و تغییرات ۲۴ ساعته'}</span></div>
            <label className="select"><span className="sr-only">مرتب‌سازی</span><select value={sortMode} onChange={event => { setSort(event.target.value); setVisibleCount(20); }}>
              {Object.entries(sortOptions).filter(([key]) => !localMarket || key !== 'cap').map(([key, label]) => <option value={key} key={key}>{label}</option>)}
            </select><ChevronDown size={14} /></label>
          </div>
          <label className="search"><Search size={20} /><span className="sr-only">جست‌وجوی رمزارز</span>
            <input value={query} onChange={event => { setQuery(event.target.value); setSearchAll(false); setVisibleCount(20); }} type="search" placeholder="جست‌وجو با نام یا نماد ارز" autoComplete="off" enterKeyHint="search" />
          </label>
          {!!displayed.length && <CoinList coins={displayed.slice(0, visibleCount)} currency={currency} watch={watch} holdings={holdings} open={setSelected} toggle={toggleWatch} compare={compare} />}
          {globalSearch && (!activeSearch || activeSearch.loading) && <p className="empty">در حال جست‌وجو در CoinGecko…</p>}
          {activeSearch?.error && <Notice>{activeSearch.error}</Notice>}
          {!displayed.length && !loading && !status.error && !activeSearch?.error && (!globalSearch || (activeSearch && !activeSearch.loading)) && <p className="empty">رمزارزی پیدا نشد.</p>}
          {loading && !displayed.length && <div className="skeletons" aria-hidden="true"><i /><i /><i /></div>}
          {displayed.length > visibleCount && <button className="wide-button" onClick={() => setVisibleCount(count => count + 20)}>نمایش ارزهای بیشتر <ChevronDown size={16} /></button>}
          {!localMarket && localQuery.length >= 2 && !!matches.length && !searchAll && <button className="wide-button" onClick={() => setSearchAll(true)}>جست‌وجو در کل CoinGecko <Search size={16} /></button>}
        </section>
      </>}
      {tab === 'watch' && <section className="secondary-page">
        <div className="page-title"><Star size={23} /><div><h2>فهرست پیگیری</h2><p>{numberText(watchCoins.length)} رمزارز ذخیره‌شده</p></div></div>
        {extraStatus && <Notice action={reload}>{extraStatus}</Notice>}
        {status.error && !loading && <Notice action={reload}>{status.error}</Notice>}
        {stale && <Notice>قیمت‌های ذخیره‌شده از {clockText(market.at)} هستند.</Notice>}
        {watchCoins.length ? <CoinList coins={watchCoins} currency={currency} watch={watch} holdings={holdings} open={setSelected} toggle={toggleWatch} compare={compare} />
          : <div className="empty-state"><Star size={27} /><p>از بازار، ستارهٔ ارزهای موردنظرتان را بزنید.</p><button className="wide-button" onClick={() => switchTab('market')}>مشاهده بازار <ArrowLeft size={16} /></button></div>}
      </section>}
      {tab === 'portfolio' && <section className="secondary-page">
        <div className="page-title"><Wallet size={23} /><div><h2>دارایی‌ها</h2><p>دفتر معاملات روی همین دستگاه</p></div>
          <button className="icon-button portfolio-add" aria-label="انتخاب ارز برای ثبت معامله" onClick={() => switchTab('market')}><Plus size={20} /></button>
        </div>
        <div className="market-hero portfolio-hero"><span className="hero-label">جمع ارزش دارایی‌ها</span>
          <PortfolioTotals owned={owned} holdings={holdings} compare={compare} />
          {!!withCost.length && <div className="period-change">سود و زیان تحقق‌نیافته در واحد انتخابی <bdi className={upDown(profit)}>{money(profit, currency)}</bdi></div>}
        </div>
        <PortfolioPerformance ledger={ledger} exchange={exchange} tomanQuotes={tomanQuotes} />
        {!!Object.keys(realized).length && <div className="ledger-sums portfolio-ledger">{Object.entries(realized).map(([code, result]) =>
          <span key={code}>سود و زیان فروش ({code === 'tmn' ? 'تومان' : currencies[code]}) <bdi>{result.unknown ? 'بخشی از بهای خرید نامشخص است' : money(result.value, code)}</bdi></span>)}</div>}
        {extraStatus && <Notice action={reload}>{extraStatus}</Notice>}
        {status.error && !loading && <Notice action={reload}>{status.error}</Notice>}
        {stale && <Notice>قیمت‌های ذخیره‌شده از {clockText(market.at)} هستند.</Notice>}
        {portfolioCoins.length ? <CoinList coins={portfolioCoins} currency={currency} watch={watch} holdings={holdings} open={coin => { setInitialPanel('trade'); setSelected(coin); }} toggle={toggleWatch} compare={compare} returns={returns} portfolio />
          : <div className="empty-state"><Wallet size={27} /><p>یک ارز را باز کنید و تعداد واحدهای دارایی‌تان را وارد کنید.</p><button className="wide-button" onClick={() => switchTab('market')}>انتخاب از بازار <ArrowLeft size={16} /></button></div>}
      </section>}
      {tab === 'alerts' && <AlertPage rules={rules} permission={permission} changed={readAlerts} goMarket={() => switchTab('market')} />}
      {tab === 'backup' && <BackupPage data={portfolio} restore={restoreBackup} />}
      {tab !== 'alerts' && tab !== 'backup' && <footer className="source">منابع قیمت <bdi>CoinGecko</bdi> · {exchangeLabels[exchange]}</footer>}
    </main>
    <nav className="bottom-nav" aria-label="ناوبری اصلی">
      {Object.entries(tabs).map(([key, label]) => {
        const Icon = tabIcons[key];
        return <button key={key} aria-current={tab === key ? 'page' : undefined} onClick={() => switchTab(key)}><Icon size={22} /><span>{label}</span></button>;
      })}
    </nav>
    {activeCoin && <Detail key={activeCoin.id + ':' + currency} coin={activeCoin} currency={currency} starred={Boolean(watch[activeCoin.id])}
      entry={ledger[activeCoin.id]} onClose={close} onToggle={toggleWatch} onSave={saveTrades} alertsChanged={readAlerts} compare={compare} initialPanel={initialPanel} />}
  </div>;
}
