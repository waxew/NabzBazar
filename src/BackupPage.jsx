import { useEffect, useState } from 'react';
import { Archive, Download, Upload } from 'lucide-react';
import { android, getAlerts } from './native';
import { exportBackup, parseBackup } from './backup';
import { numberText } from './market';

const backupDate = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });

export default function BackupPage({ data, restore }) {
  const [preview, setPreview] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const bridge = android();

  useEffect(() => {
    if (!bridge?.takeBackupResult) return;
    function read() {
      const result = bridge.takeBackupResult();
      if (!result) return;
      try {
        const { kind, data } = JSON.parse(result);
        if (kind === 'cancel') return;
        if (kind === 'error') throw new Error('باز کردن یا ذخیرهٔ فایل انجام نشد. حداکثر اندازهٔ فایل ۷۵۰ کیلوبایت است.');
        setError('');
        if (kind === 'saved') setMessage('فایل پشتیبان ذخیره شد.');
        if (kind === 'import') {
          setPreview(null);
          setMessage('');
          setPreview(parseBackup(data));
        }
      } catch (error) { setError(error.message); }
    }
    window.readNativeBackupResult = read;
    read();
    return () => { delete window.readNativeBackupResult; };
  }, [bridge]);

  function pick(kind) {
    setError('');
    setMessage('');
    setPreview(null);
    if (kind === 'export') bridge.exportBackup(exportBackup(data, getAlerts()));
    else bridge.importBackup();
  }

  function merge() {
    try {
      restore(preview);
      setPreview(null);
      setMessage('فایل بازیابی شد و داده‌ها با اطلاعات فعلی ادغام شدند.');
    } catch (error) { setError(error.message); }
  }

  return <section className="secondary-page backup-page">
    <div className="page-title"><Archive size={23} /><div><h2>پشتیبان‌گیری</h2><p>معاملات، فهرست پیگیری و هشدارها</p></div></div>
    <p className="form-hint">فایل پشتیبان JSON شامل اطلاعات دارایی شماست. آن را در جای امن نگه دارید.</p>
    <button className="primary-button" disabled={!bridge?.exportBackup} onClick={() => pick('export')}><Download size={18} /> ذخیرهٔ فایل پشتیبان</button>
    <button className="wide-button" disabled={!bridge?.importBackup} onClick={() => pick('import')}><Upload size={18} /> انتخاب فایل برای بازیابی</button>
    {error && <p role="alert" className="backup-feedback negative">{error}</p>}
    {message && <p role="status" className="backup-feedback positive">{message}</p>}
    {preview && <div className="backup-preview">
      <h3>پیش‌نمایش بازیابی</h3>
      <p>{backupDate.format(preview.exportedAt)}</p>
      <ul><li>{numberText(preview.count)} معامله</li><li>{numberText(Object.keys(preview.watch).length)} ارز در فهرست پیگیری</li><li>{numberText(Object.keys(preview.alerts).length)} هشدار</li></ul>
      <p className="form-hint">موارد تکراری یک‌بار نگه داشته می‌شن و اطلاعات فعلی حفظ می‌شن.</p>
      <button className="primary-button" onClick={merge}>ادغام با اطلاعات فعلی</button>
      <button className="wide-button" onClick={() => { setPreview(null); setError(''); }}>انصراف</button>
    </div>}
  </section>;
}
