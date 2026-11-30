const pending = new Map();
let requestId = 0;

window.completeMarketRequest = (id, success, body) => {
  const callback = pending.get(id);
  if (callback) callback(success, body);
};

export function nativeRequest(provider, type, symbol, days, signal) {
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const settle = (error, data) => {
      clearTimeout(timer);
      pending.delete(id);
      signal?.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve(data);
    };
    const abort = () => settle(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(() => settle(new Error('ارتباط با صرافی برقرار نشد.')), 13000);
    if (signal?.aborted) { abort(); return; }
    signal?.addEventListener('abort', abort, { once: true });
    pending.set(id, (success, body) => {
      try {
        if (!success) throw new Error(body);
        settle(null, JSON.parse(body));
      } catch (error) { settle(error); }
    });
    try { window.NabzAndroid.requestMarket(id, provider, type, symbol, days); }
    catch (error) { settle(error); }
  });
}

export const android = () => window.NabzAndroid;
export function getAlerts() {
  try { return JSON.parse(android()?.alertState() ?? '{}'); }
  catch { return {}; }
}
