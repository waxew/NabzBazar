const BASE_URL = 'https://api.coingecko.com/api/v3';

async function get(path, params, signal) {
  const timeout = new AbortController();
  const abort = () => timeout.abort();
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 12000);
  try {
    const response = await fetch(BASE_URL + path + '?' + new URLSearchParams(params), { signal: timeout.signal });
    if (response.status === 429) throw new Error('تعداد درخواست‌ها زیاد شده. کمی بعد دوباره امتحان کنید.');
    if (!response.ok) throw new Error('دریافت داده از CoinGecko انجام نشد.');
    return await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timeout.signal.aborted || error instanceof TypeError) throw new Error('ارتباط برقرار نشد. اتصال اینترنت را بررسی کنید.');
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export function fetchData(currency, { ids, sparkline = true, signal } = {}) {
  return get('/coins/markets', {
    vs_currency: currency,
    order: 'market_cap_desc',
    per_page: ids ? ids.length : 100,
    page: 1,
    sparkline: String(sparkline),
    price_change_percentage: '7d',
    ...(ids ? { ids: ids.join(',') } : {}),
  }, signal);
}

export function searchCoin(query, signal) {
  return get('/search', { query }, signal);
}

export function marketChart(id, currency, days, signal) {
  return get('/coins/' + encodeURIComponent(id) + '/market_chart', {
    vs_currency: currency,
    days,
  }, signal);
}
