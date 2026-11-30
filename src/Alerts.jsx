import { useState } from 'react';
import { Bell, RefreshCw, Trash2 } from 'lucide-react';
import { exchangeLabels, isLocalMarket } from './iranMarket';
import { currencies, money, rawNumber } from './market';
import { nextTradeId, tradeValue } from './ledger';
import { android } from './native';

const date = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
const condition = direction => direction === 'above' ? 'برابر یا بالاتر از' : 'برابر یا پایین‌تر از';
const source = currency => isLocalMarket(currency) ? exchangeLabels[currency] : 'CoinGecko';

export function AlertForm({ coin, currency, changed }) {
  const [direction, setDirection] = useState('above');
  const [target, setTarget] = useState('');
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  const local = isLocalMarket(currency);
  const supported = local ? coin.source === currency && Boolean(coin.exchangePair) : !coin.id.startsWith('exchange:');

  function submit(event) {
    event.preventDefault();
    const threshold = tradeValue(rawNumber(target));
    if (!threshold) {
      setFailed(true);
      setMessage('قیمت هدف باید عدد مثبت باشد.');
      return;
    }
    const bridge = android();
    const saved = bridge?.addAlert(JSON.stringify({
      id: nextTradeId(), coinId: coin.id, pair: local ? coin.exchangePair : '', name: coin.name.slice(0, 100),
      currency, target: threshold, direction, createdAt: Date.now(),
    }));
    setFailed(!saved);
    setMessage(saved ? 'هشدار ثبت شد.' : 'هشدار ذخیره نشد. حداکثر ۳۰ هشدار می‌توانید نگه دارید.');
    if (saved) {
      setTarget('');
      changed();
      if (!bridge.notificationsEnabled()) bridge.enableNotifications();
    }
  }
  if (!android()) return <p className="form-hint">اعلان پس‌زمینه در نسخهٔ اندروید فعال است.</p>;
  if (!supported) return <p className="form-hint">برای این ارز در منبع قیمت انتخابی بازاری پیدا نشد.</p>;

  return <form className="holding-form alert-form" onSubmit={submit}>
    <p className="form-hint">منبع هشدار {source(currency)} است. هشدار پس از یک اعلان پایان می‌یابد.</p>
    <label>شرط قیمت<select value={direction} onChange={event => setDirection(event.target.value)}>
      <option value="above">برابر یا بالاتر از</option><option value="below">برابر یا پایین‌تر از</option>
    </select></label>
    <label>قیمت هدف ({local ? 'تومان' : currencies[currency]})<input required inputMode="decimal" value={target} onChange={event => setTarget(event.target.value)} /></label>
    {message && <p role={failed ? 'alert' : 'status'} className={failed ? 'negative' : 'positive'}>{message}</p>}
    <button type="submit" className="primary-button"><Bell size={17} /> ذخیره هشدار</button>
  </form>;
}

export function AlertPage({ rules, permission, changed, goMarket }) {
  const items = Object.values(rules).sort((a, b) => b.createdAt - a.createdAt);
  const [notice, setNotice] = useState('');
  const bridge = android();
  return <section className="secondary-page">
    <div className="page-title"><Bell size={23} /><div><h2>هشدار قیمت</h2><p>پایش قیمت حتی پس از بستن معمولی برنامه</p></div></div>
    <p className="form-hint alert-help">زمان بررسی در پس‌زمینه را اندروید تعیین می‌کند و ممکن است اعلان با تأخیر برسد.</p>
    {bridge && !permission && <div className="notice"><span>اجازهٔ اعلان لازم است.</span><button className="text-button" onClick={() => bridge.enableNotifications()}>فعال‌کردن اعلان</button></div>}
    {items.length ? <div className="trade-history">
      {items.map(rule => <div className="history-row alert-row" key={rule.id}>
        <div><strong dir="auto">{rule.name}</strong><small>{source(rule.currency)}</small></div>
        <div className="trade-values"><span>{condition(rule.direction)} <bdi>{money(Number(rule.target), rule.currency)}</bdi></span>
          <small className={rule.triggeredAt ? 'positive' : ''}>{rule.triggeredAt ? 'اعلان شد · ' + date.format(rule.triggeredAt) : 'در انتظار'}</small></div>
        <button type="button" className="icon-button" aria-label={'حذف هشدار ' + rule.name} onClick={() => { bridge?.removeAlert(rule.id); changed(); }}><Trash2 size={16} /></button>
      </div>)}
    </div> : <div className="empty-state"><Bell size={26} /><p>یک ارز را از بازار باز کنید و قیمت هدف را در بخش هشدار وارد کنید.</p><button className="wide-button" onClick={goMarket}>مشاهدهٔ بازار</button></div>}
    {permission && items.some(rule => !rule.triggeredAt) && <button className="wide-button" onClick={() => setNotice(bridge.checkAlerts() ? 'بررسی به اندروید سپرده شد.' : 'فعلاً امکان زمان‌بندی بررسی نیست.')}><RefreshCw size={16} /> بررسی قیمت‌ها</button>}
    {notice && <p className="form-hint" role="status">{notice}</p>}
  </section>;
}
