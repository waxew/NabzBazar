import { android } from './native';
import { readLocal } from './market';
import { migrateLegacyHoldings } from './ledger';

const portfolioKey = 'crypto-market:portfolio-data';
const pendingKey = 'crypto-market:backup-pending';

function commitRestore(next, alerts, retry = false) {
  const bridge = android();
  if (!bridge?.mergeBackupAlerts) throw new Error('بازیابی در برنامهٔ اندروید انجام می‌شود.');
  if (!retry) localStorage.setItem(pendingKey, JSON.stringify({ next, alerts }));
  if (Object.keys(alerts).length && !bridge.mergeBackupAlerts(JSON.stringify(alerts))) {
    localStorage.removeItem(pendingKey);
    throw new Error('هشدارها بازیابی نشدند. بعد از ادغام، حداکثر ۳۰ هشدار می‌توانید داشته باشید.');
  }
  localStorage.setItem(portfolioKey, JSON.stringify(next));
  localStorage.removeItem(pendingKey);
}

export function restoreData(next, alerts) {
  try { commitRestore(next, alerts); }
  catch (error) {
    if (error instanceof DOMException) throw new Error('فضای ذخیره‌سازی کافی نیست. کمی فضا آزاد کنید و دوباره تلاش کنید.');
    throw error;
  }
}

export function loadPortfolio() {
  try {
    const pending = JSON.parse(localStorage.getItem(pendingKey));
    if (pending?.next && pending?.alerts && android()?.mergeBackupAlerts) commitRestore(pending.next, pending.alerts, true);
  } catch { /* Use the last successfully saved portfolio if storage is unavailable. */ }
  return readLocal('portfolio-data', null) ?? {
    watch: readLocal('watch', {}),
    ledger: readLocal('ledger', null) ?? migrateLegacyHoldings(readLocal('holdings', {})),
  };
}
