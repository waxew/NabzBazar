import { android, nativeRequest } from './native';

export const exchangeLabels = { 'tmn-nobitex': 'نوبیتکس', 'tmn-wallex': 'والکس' };
const bases = { nobitex: 'https://apiv2.nobitex.ir', wallex: 'https://api.wallex.ir' };
const markets = { nobitex: '/market/stats?dstCurrency=rls', wallex: '/v1/markets' };
const known = {
  btc: ['bitcoin', 'Bitcoin'], eth: ['ethereum', 'Ethereum'], usdt: ['tether', 'Tether'],
  bnb: ['binancecoin', 'BNB'], xrp: ['ripple', 'XRP'], sol: ['solana', 'Solana'],
  usdc: ['usd-coin', 'USDC'], doge: ['dogecoin', 'Dogecoin'], ada: ['cardano', 'Cardano'],
  trx: ['tron', 'TRON'], ton: ['the-open-network', 'Toncoin'], avax: ['avalanche-2', 'Avalanche'],
  link: ['chainlink', 'Chainlink'], xlm: ['stellar', 'Stellar'], ltc: ['litecoin', 'Litecoin'],
  bch: ['bitcoin-cash', 'Bitcoin Cash'], dot: ['polkadot', 'Polkadot'], hbar: ['hedera-hashgraph', 'Hedera'],
  shib: ['shiba-inu', 'Shiba Inu'], sui: ['sui', 'Sui'], uni: ['uniswap', 'Uniswap'],
  xmr: ['monero', 'Monero'], near: ['near', 'NEAR'], pepe: ['pepe', 'Pepe'],
  atom: ['cosmos', 'Cosmos'], etc: ['ethereum-classic', 'Ethereum Classic'], fil: ['filecoin', 'Filecoin'],
  aave: ['aave', 'Aave'], arb: ['arbitrum', 'Arbitrum'], op: ['optimism', 'Optimism'],
  pol: ['polygon-ecosystem-token', 'POL'], dai: ['dai', 'Dai'], zec: ['zcash', 'Zcash'],
  dash: ['dash', 'Dash'], grt: ['the-graph', 'The Graph'], xaut: ['tether-gold', 'Tether Gold'],
  paxg: ['pax-gold', 'PAX Gold'], not: ['notcoin', 'Notcoin'], wld: ['worldcoin-wld', 'Worldcoin'],
};

export const isLocalMarket = currency => Object.prototype.hasOwnProperty.call(exchangeLabels, currency);
export const accountingCurrency = currency => isLocalMarket(currency) ? 'tmn' : currency;

function numeric(value) {
  if (value == null || value === '') return null;
  const result = Number(value);
  return Number.isFinite(result) ? result : null;
}

async function exchangeRequest(currency, type, symbol, days, signal) {
  const provider = currency.split('-')[1];
  if (android()) return nativeRequest(provider, type, symbol, days, signal);
  const to = Math.floor(Date.now() / 1000);
  const resolution = days === 90 ? (provider === 'wallex' ? '1D' : 'D') : '60';
  const query = new URLSearchParams({ symbol, resolution, from: to - days * 86400, to });
  const path = type === 'markets' ? markets[provider]
    : (provider === 'wallex' ? '/v1/udf/history?' : '/market/udf/history?') + query;
  const response = await fetch(bases[provider] + path, { signal });
  if (!response.ok) throw new Error('قیمت از ' + exchangeLabels[currency] + ' در دسترس نیست.');
  return await response.json();
}

function exchangeCoin(symbol, name, pair, quote, source) {
  const [id, commonName] = known[symbol] ?? ['exchange:' + symbol, symbol.toUpperCase()];
  return { id, name: name || commonName, symbol, exchangePair: pair, source, ...quote };
}

export function normalizeExchangeMarket(currency, payload, receivedAt) {
  const at = new Date(receivedAt).toISOString();
  if (currency === 'tmn-nobitex' && payload.status === 'ok' && payload.stats) {
    return Object.entries(payload.stats).filter(([pair, stats]) => /^[a-z0-9]+-rls$/.test(pair) && !stats.isClosed)
      .map(([pair, stats]) => {
        const symbol = pair.split('-')[0];
        const rial = value => numeric(value) == null ? null : numeric(value) / 10;
        return exchangeCoin(symbol, null, symbol.toUpperCase() + 'IRT', {
          current_price: rial(stats.latest), price_change_percentage_24h: numeric(stats.dayChange),
          total_volume: rial(stats.volumeDst), high_24h: rial(stats.dayHigh), low_24h: rial(stats.dayLow),
          last_updated: at,
        }, currency);
      }).filter(coin => coin.current_price > 0);
  }
  const pairs = payload.result?.symbols;
  if (currency === 'tmn-wallex' && payload.success && pairs) {
    return Object.values(pairs).filter(pair => pair.quoteAsset === 'TMN' && pair.isMarketTypeEnable !== false && pair.stats)
      .map(pair => exchangeCoin(pair.baseAsset.toLowerCase(), pair.faBaseAsset, pair.symbol, {
        image: pair.baseAsset_png_icon, current_price: numeric(pair.stats.lastPrice),
        price_change_percentage_24h: numeric(pair.stats['24h_ch']), total_volume: numeric(pair.stats['24h_quoteVolume']),
        high_24h: numeric(pair.stats['24h_highPrice']), low_24h: numeric(pair.stats['24h_lowPrice']),
        last_updated: at,
      }, currency)).filter(coin => coin.current_price > 0);
  }
  throw new Error('پاسخ قیمت از ' + exchangeLabels[currency] + ' معتبر نبود.');
}

export async function fetchExchange(currency, signal) {
  const data = await exchangeRequest(currency, 'markets', '', 0, signal);
  return normalizeExchangeMarket(currency, data, Date.now());
}

export async function fetchExchangeChart(coin, currency, days, signal) {
  if (coin.source !== currency || !coin.exchangePair) return { prices: [] };
  const data = await exchangeRequest(currency, 'chart', coin.exchangePair, days, signal);
  if (data.s === 'no_data') return { prices: [] };
  if (data.s !== 'ok' || !Array.isArray(data.t) || !Array.isArray(data.c)) throw new Error('دادهٔ نمودار صرافی در دسترس نیست.');
  // Both TradingView endpoints return close prices for their toman pairs directly in toman.
  return { prices: data.t.map((value, index) => [Number(value) * 1000, numeric(data.c[index])])
    .filter(([time, price]) => Number.isFinite(time) && price > 0) };
}
