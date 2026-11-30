import { useState } from 'react';
import { History, Trash2 } from 'lucide-react';
import { accountingCurrency } from './iranMarket';
import { currencies, money, numberText, rawNumber } from './market';
import { nextTradeId, summarizeLedger, tradeValue } from './ledger';

const units = { usd: currencies.usd, eur: currencies.eur, gbp: currencies.gbp, aed: currencies.aed, tmn: 'تومان' };
const dateText = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });

function todayInput() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

export default function TradePanel({ coin, marketCurrency, entry, update }) {
  const summary = summarizeLedger(entry);
  const [side, setSide] = useState('buy');
  const [unit, setUnit] = useState(entry?.currency ?? accountingCurrency(marketCurrency));
  const [at, setAt] = useState(todayInput);
  const [amount, setAmount] = useState('');
  const [price, setPrice] = useState('');
  const [fee, setFee] = useState('');
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [removeId, setRemoveId] = useState(null);
  const currency = entry?.currency ?? unit;
  const label = units[currency];

  function commit(trades, message) {
    const next = { currency, coin: entry?.coin ?? { id: coin.id, name: coin.name, symbol: coin.symbol, image: coin.image }, trades };
    if (!summarizeLedger(next).valid) {
      setConfirmation('');
      setError('موجودی در تاریخ یکی از فروش‌ها کافی نیست، یا کارمزد فروش از مبلغ معامله بیشتر است.');
      return false;
    }
    update(coin.id, trades.length ? next : null);
    setError('');
    setConfirmation(message);
    setRemoveId(null);
    return true;
  }

  function submit(event) {
    event.preventDefault();
    const quantity = tradeValue(rawNumber(amount));
    const tradePrice = tradeValue(rawNumber(price));
    const tradeFee = tradeValue(rawNumber(fee) || '0', true);
    const date = new Date(at).getTime();
    if (quantity == null || tradePrice == null || tradeFee == null || !Number.isFinite(date) || date > Date.now() + 60000) {
      setError('تعداد و قیمت باید مثبت باشند، کارمزد نباید منفی باشد و تاریخ باید معتبر باشد.');
      setConfirmation('');
      return;
    }
    const sequence = Math.max(0, ...summary.trades.map(trade => trade.sequence)) + 1;
    if (commit([...summary.trades, { id: nextTradeId(), side, quantity, price: tradePrice, fee: tradeFee, at: date, sequence }], 'معامله ثبت شد.')) {
      setAmount('');
      setPrice('');
      setFee('');
    }
  }

  return <section className="trade-panel">
    <h3><History size={19} /> دفتر معاملات {coin.symbol.toUpperCase()}</h3>
    {entry && <p className="form-hint">موجودی {numberText(summary.amount)} واحد · ارز ثبت معاملات {label}</p>}
    <form className="holding-form" onSubmit={submit}>
      <div className="ranges trade-side">
        <button type="button" aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>خرید</button>
        <button type="button" aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>فروش</button>
      </div>
      {!entry && <label>واحد قیمت و کارمزد<select value={unit} onChange={event => setUnit(event.target.value)}>
        {Object.entries(units).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
      </select></label>}
      <label>تاریخ و زمان معامله<input type="datetime-local" value={at} onChange={event => setAt(event.target.value)} required /></label>
      <div className="form-grid">
        <label>تعداد واحد<input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} placeholder="۰٫۵" required /></label>
        <label>قیمت هر واحد ({label})<input inputMode="decimal" value={price} onChange={event => setPrice(event.target.value)} required /></label>
      </div>
      <label>کارمزد کل معامله ({label})<input inputMode="decimal" value={fee} onChange={event => setFee(event.target.value)} placeholder="۰" /></label>
      {error && <p role="alert" className="negative">{error}</p>}
      {confirmation && <p role="status" className="positive">{confirmation}</p>}
      <button className="primary-button" type="submit">ثبت {side === 'buy' ? 'خرید' : 'فروش'}</button>
    </form>
    {!!summary.trades.length && <div className="trade-history">
      <div className="ledger-sums">
        <span>کارمزدهای ثبت‌شده <bdi>{money(summary.fees, currency)}</bdi></span>
        {!!summary.sales && <span>سود و زیان فروش <bdi>{summary.realized != null ? money(summary.realized, currency) : 'بهای خرید نامشخص'}</bdi></span>}
      </div>
      {[...summary.trades].reverse().map(trade => <div key={trade.id} className="history-row">
        <div><strong>{trade.at === 0 ? 'موجودی منتقل‌شده' : trade.side === 'buy' ? 'خرید' : 'فروش'}</strong>
          <small>{trade.at > 0 && dateText.format(trade.at)} · {numberText(Number(trade.quantity))} واحد</small></div>
        <div className="trade-values"><bdi>{trade.price == null ? '—' : money(Number(trade.price), currency)}</bdi><small>کارمزد {money(Number(trade.fee), currency)}</small></div>
        {removeId === trade.id ? <div className="confirm-remove"><button className="text-button negative" type="button" onClick={() => commit(summary.trades.filter(item => item.id !== trade.id), 'معامله حذف شد.')}>تأیید</button><button className="text-button" type="button" onClick={() => setRemoveId(null)}>لغو</button></div>
          : <button type="button" className="icon-button" aria-label="حذف معامله" onClick={() => setRemoveId(trade.id)}><Trash2 size={16} /></button>}
      </div>)}
    </div>}
  </section>;
}
